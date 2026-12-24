using System;
using System.Collections;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.CompilerServices;
using CompositeParts.API;
using CompositeParts.Core;
using HarmonyLib;
using SFS.Builds;
using SFS.Parts;
using SFS.Parts.Modules;
using UnityEngine;

namespace CompositeParts.Patches
{
    /// <summary>
    /// Allows overlapping/stacked composite parts in the VAB to stay full-color (not turn gray)
    /// and still connect surfaces while the Part Clipping cheat remains turned OFF,
    /// without letting unrelated non-composite parts clip when OverlapScope is CompositePartsOnly.
    /// </summary>
    internal static class OverlapClipPatches
    {
        private static bool _applied;

        private static Type _sandboxSettingsType;
        private static FieldInfo _sandboxMainField;
        private static FieldInfo _sandboxSettingsField;
        private static FieldInfo _partClippingField;

        private static MethodInfo _polygonIntersectPartsMethod;
        private static MethodInfo _polygonIntersectPolygonDataArrayMethod;
        private static MethodInfo _surfaceConnectPartsMethod;

        private static readonly HashSet<Type> _polygonObjectTypes = new HashSet<Type>();
        private static readonly ConditionalWeakTable<object, object> _compositePolygonTable =
            new ConditionalWeakTable<object, object>();
        private static readonly object _compositeMarker = new object();

        [ThreadStatic]
        private static int _globalBypassDepth;

        [ThreadStatic]
        private static bool _inPromotePass;

        [ThreadStatic]
        private static bool _inRawOverlapProbe;

        public static void Apply(Harmony harmony)
        {
            if (_applied || harmony == null) return;
            _applied = true;

            ResolveSandboxFields();
            DiscoverPolygonTypes();
            ResolveGeometryHelpers();

            PatchPolygonProducers(harmony);
            PatchPairwiseOverlapMethods(harmony);
            PatchBuildGridMethods(harmony);
            PatchHoldGridMethods(harmony);
            PatchPartGridMethods(harmony);
            PatchSurfaceConnectionMethods(harmony);

            Debug.Log("[CompositeParts] OverlapClipPatches initialized (default scope: " +
                      CompositePartsSettings.Current.OverlapScope +
                      ", tracked polygon types: " + _polygonObjectTypes.Count + ").");
        }

        public static void RefreshBuildGridVisuals()
        {
            if (BuildManager.main == null || BuildManager.main.buildGrid == null) return;

            try
            {
                BuildGrid grid = BuildManager.main.buildGrid;
                TagAllCompositePolygonsInBuild();
                PromoteEligibleInactiveParts(grid);
                InvokeZeroArgMethodsByName(grid, "UpdateBuildSpace", "UpdatePartColor", "UpdatePartColors", "UpdateParts", "OnPartsChanged");
            }
            catch (Exception ex)
            {
                Debug.LogWarning("[CompositeParts] Failed refreshing BuildGrid visuals: " + ex.Message);
            }
        }

        private static void ResolveSandboxFields()
        {
            string[] sandboxTypeNames =
            {
                "SFS.World.SandboxSettings",
                "SFS.WorldBase.SandboxSettings",
                "SFS.Builds.SandboxSettings",
                "SFS.SandboxSettings",
                "SandboxSettings"
            };

            for (int i = 0; i < sandboxTypeNames.Length; i++)
            {
                _sandboxSettingsType = AccessTools.TypeByName(sandboxTypeNames[i]);
                if (_sandboxSettingsType != null) break;
            }

            if (_sandboxSettingsType == null) return;

            _sandboxMainField = AccessTools.Field(_sandboxSettingsType, "main");
            _sandboxSettingsField = AccessTools.Field(_sandboxSettingsType, "settings");
            if (_sandboxSettingsField != null)
            {
                _partClippingField = AccessTools.Field(_sandboxSettingsField.FieldType, "partClipping");
            }
        }

        private static void DiscoverPolygonTypes()
        {
            string[] explicitNames =
            {
                "SFS.Parts.Modules.Polygon",
                "SFS.Parts.Modules.PolygonFast",
                "SFS.Parts.Modules.ConvexPolygon",
                "SFS.Parts.Modules.Polygon+ConvexPolygon",
                "SFS.Parts.ConvexPolygon",
                "Polygon",
                "ConvexPolygon"
            };

            for (int i = 0; i < explicitNames.Length; i++)
            {
                AddPolygonTypeRecursive(AccessTools.TypeByName(explicitNames[i]), 1);
            }

            // Inspect PolygonData fields/properties directly so any SFS version's internal
            // Polygon / ConvexPolygon / PolygonFast types are discovered automatically.
            AddPolygonTypeMembers(typeof(PolygonData), 2);
        }

        private static void AddPolygonTypeMembers(Type ownerType, int depth)
        {
            if (ownerType == null || depth <= 0) return;

            FieldInfo[] fields = ownerType.GetFields(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
            for (int i = 0; i < fields.Length; i++)
            {
                AddPolygonTypeRecursive(fields[i].FieldType, depth - 1);
            }

            PropertyInfo[] props = ownerType.GetProperties(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
            for (int i = 0; i < props.Length; i++)
            {
                if (!props[i].CanRead || props[i].GetIndexParameters().Length != 0) continue;
                AddPolygonTypeRecursive(props[i].PropertyType, depth - 1);
            }
        }

        private static void AddPolygonTypeRecursive(Type t, int depth)
        {
            if (t == null) return;

            Type elem = UnwrapContainerElementType(t);
            if (elem == null || elem.IsPrimitive || elem == typeof(string) || elem == typeof(decimal)) return;
            if (typeof(UnityEngine.Object).IsAssignableFrom(elem)) return;

            string ns = elem.Namespace ?? string.Empty;
            if (ns.StartsWith("UnityEngine", StringComparison.Ordinal) || ns.StartsWith("System", StringComparison.Ordinal))
            {
                return;
            }

            string name = elem.Name;
            bool looksLikePolygon =
                name.IndexOf("Polygon", StringComparison.OrdinalIgnoreCase) >= 0 ||
                name.IndexOf("Poly", StringComparison.OrdinalIgnoreCase) >= 0 ||
                name.IndexOf("Convex", StringComparison.OrdinalIgnoreCase) >= 0;

            if (!looksLikePolygon) return;

            if (_polygonObjectTypes.Add(elem) && depth > 0)
            {
                AddPolygonTypeMembers(elem, depth);
            }
        }

        private static Type UnwrapContainerElementType(Type t)
        {
            if (t == null) return null;
            if (t.IsByRef) t = t.GetElementType();
            if (t == null) return null;
            if (t.IsArray) return t.GetElementType();
            if (t.IsGenericType)
            {
                Type[] args = t.GetGenericArguments();
                if (args.Length == 1) return args[0];
            }
            return t;
        }

        private static void ResolveGeometryHelpers()
        {
            string[] candidateTypes =
            {
                "SFS.Parts.Modules.Polygon",
                "Polygon",
                "SFS.Parts.Part_Utility",
                "Part_Utility",
                "SFS.Parts.Modules.Polygon_Utility",
                "Polygon_Utility"
            };

            int bestPartsScore = int.MaxValue;
            int bestPolyArrayScore = int.MaxValue;

            for (int t = 0; t < candidateTypes.Length; t++)
            {
                Type geomType = AccessTools.TypeByName(candidateTypes[t]);
                if (geomType == null) continue;

                MethodInfo[] methods = geomType.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static);
                for (int i = 0; i < methods.Length; i++)
                {
                    MethodInfo m = methods[i];
                    if (m.ReturnType != typeof(bool)) continue;
                    bool matchName =
                        m.Name.IndexOf("Overlap", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        m.Name.IndexOf("Intersect", StringComparison.OrdinalIgnoreCase) >= 0;
                    if (!matchName) continue;

                    ParameterInfo[] p = m.GetParameters();
                    if (p.Length < 2) continue;

                    // Also record any polygon parameter types discovered here
                    AddPolygonTypeRecursive(p[0].ParameterType, 1);
                    AddPolygonTypeRecursive(p[1].ParameterType, 1);

                    if (!AreRemainingParametersInvocable(p, 2)) continue;

                    int score = p.Length == 3 && p[2].ParameterType == typeof(float) ? 0 : (p.Length == 2 ? 1 : p.Length);

                    if (p[0].ParameterType == typeof(Part) && p[1].ParameterType == typeof(Part))
                    {
                        if (score < bestPartsScore)
                        {
                            bestPartsScore = score;
                            _polygonIntersectPartsMethod = m;
                        }
                    }
                    else if (p[0].ParameterType == typeof(PolygonData[]) && p[1].ParameterType == typeof(PolygonData[]))
                    {
                        if (score < bestPolyArrayScore)
                        {
                            bestPolyArrayScore = score;
                            _polygonIntersectPolygonDataArrayMethod = m;
                        }
                    }
                }
            }

            Type surfaceUtility = AccessTools.TypeByName("SFS.Parts.Modules.SurfaceUtility") ?? AccessTools.TypeByName("SurfaceUtility");
            if (surfaceUtility != null)
            {
                MethodInfo[] methods = surfaceUtility.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static);
                for (int i = 0; i < methods.Length; i++)
                {
                    MethodInfo m = methods[i];
                    if (m.Name.IndexOf("SurfacesConnect", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        _surfaceConnectPartsMethod = m;
                        break;
                    }
                }
            }
        }

        private static bool AreRemainingParametersInvocable(ParameterInfo[] parameters, int startIndex)
        {
            for (int i = startIndex; i < parameters.Length; i++)
            {
                if (parameters[i].IsOut || parameters[i].ParameterType.IsByRef) return false;
                if (i == 2 && parameters[i].ParameterType == typeof(float)) continue;
                if (!parameters[i].IsOptional && !parameters[i].HasDefaultValue) return false;
            }
            return true;
        }

        private static void PatchPolygonProducers(Harmony harmony)
        {
            if (_polygonObjectTypes.Count == 0) return;

            string[] producerTypes =
            {
                "SFS.Parts.Part_Utility",
                "Part_Utility",
                "SFS.Parts.Modules.PolygonData",
                "PolygonData"
            };

            HashSet<Type> seen = new HashSet<Type>();
            HarmonyMethod postfix = new HarmonyMethod(typeof(OverlapClipPatches), nameof(PolygonProducerPostfix));

            for (int t = 0; t < producerTypes.Length; t++)
            {
                Type target = AccessTools.TypeByName(producerTypes[t]);
                if (target == null || !seen.Add(target)) continue;

                List<MethodInfo> declared = AccessTools.GetDeclaredMethods(target);
                for (int i = 0; i < declared.Count; i++)
                {
                    MethodInfo m = declared[i];
                    if (m == null || m.IsAbstract || m.ContainsGenericParameters) continue;

                    if (!IsTrackedPolygonOrContainerType(m.ReturnType)) continue;

                    try
                    {
                        harmony.Patch(m, postfix: postfix);
                    }
                    catch
                    {
                    }
                }
            }
        }

        private static void PolygonProducerPostfix(object __instance, object[] __args, object __result)
        {
            if (__result == null) return;

            List<Part> owners = new List<Part>();
            if (__instance is Component comp)
            {
                Part p = comp.GetComponentInParent<Part>();
                if (p != null) owners.Add(p);
            }
            else if (__args != null)
            {
                for (int i = 0; i < __args.Length; i++)
                {
                    ResolvePartsFromArg(__args[i], owners);
                }
            }

            if (owners.Count == 0) return;

            for (int i = 0; i < owners.Count; i++)
            {
                if (!IsPartOverlapAllowed(owners[i]))
                {
                    return;
                }
            }

            RegisterPolygonObject(__result);
        }

        private static void PatchPairwiseOverlapMethods(Harmony harmony)
        {
            string[] typeNames =
            {
                "SFS.Parts.Modules.Polygon",
                "Polygon",
                "SFS.Parts.Part_Utility",
                "Part_Utility",
                "SFS.Parts.Modules.PolygonData",
                "PolygonData",
                "SFS.Parts.Modules.Polygon_Utility",
                "Polygon_Utility",
                "SFS.Builds.BuildGrid",
                "BuildGrid",
                "SFS.Builds.HoldGrid",
                "HoldGrid",
                "SFS.Builds.PartGrid",
                "PartGrid"
            };

            HashSet<Type> seenTypes = new HashSet<Type>();
            HarmonyMethod prefix = new HarmonyMethod(typeof(OverlapClipPatches), nameof(PairwiseOverlapPrefix));

            for (int t = 0; t < typeNames.Length; t++)
            {
                Type target = AccessTools.TypeByName(typeNames[t]);
                if (target == null || !seenTypes.Add(target)) continue;

                List<MethodInfo> declared = AccessTools.GetDeclaredMethods(target);
                for (int i = 0; i < declared.Count; i++)
                {
                    MethodInfo m = declared[i];
                    if (m == null || m.IsAbstract || m.ContainsGenericParameters || m.IsSpecialName) continue;
                    if (m.ReturnType != typeof(bool)) continue;

                    bool isOverlapName =
                        m.Name.IndexOf("Overlap", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        m.Name.IndexOf("Intersect", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        m.Name.IndexOf("Collide", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        m.Name.IndexOf("Collision", StringComparison.OrdinalIgnoreCase) >= 0;
                    if (!isOverlapName) continue;

                    ParameterInfo[] parameters = m.GetParameters();
                    if (parameters.Length < 2) continue;

                    Type t0 = parameters[0].ParameterType;
                    Type t1 = parameters[1].ParameterType;

                    bool side0Supported = IsOverlapArgTypeSupported(t0);
                    bool side1Supported = IsOverlapArgTypeSupported(t1);
                    if (!side0Supported || !side1Supported) continue;

                    try
                    {
                        harmony.Patch(m, prefix: prefix);
                    }
                    catch (Exception ex)
                    {
                        Debug.LogWarning("[CompositeParts] Skipped pairwise overlap patch on " + target.Name + "." + m.Name + ": " + ex.Message);
                    }
                }
            }
        }

        private static bool IsOverlapArgTypeSupported(Type t)
        {
            if (t == null) return false;
            if (t.IsByRef) t = t.GetElementType();
            if (t == null) return false;

            Type elem = UnwrapContainerElementType(t);
            if (elem == typeof(Part) || elem == typeof(PolygonData)) return true;
            return IsTrackedPolygonOrContainerType(t);
        }

        private static void PatchBuildGridMethods(Harmony harmony)
        {
            string[] keywords =
            {
                "Add",
                "Remove",
                "Update",
                "Overlap",
                "Check",
                "Active",
                "Inactive",
                "Color",
                "Space",
                "Duplicate",
                "Drop",
                "Place",
                "Move",
                "Refresh",
                "Sync",
                "Validate"
            };

            PatchKeywordMethods(
                harmony,
                typeof(BuildGrid),
                keywords,
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridPrefix)),
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(BuildGridPostfix)),
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridFinalizer))
            );
        }

        private static void PatchHoldGridMethods(Harmony harmony)
        {
            string[] keywords =
            {
                "Hold",
                "Take",
                "End",
                "Drop",
                "Input",
                "Overlap",
                "Check",
                "Color",
                "Add",
                "Remove",
                "Import",
                "StartImport"
            };

            PatchKeywordMethods(
                harmony,
                typeof(HoldGrid),
                keywords,
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridPrefix)),
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(HoldGridPostfix)),
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridFinalizer))
            );
        }

        private static void PatchPartGridMethods(Harmony harmony)
        {
            Type partGridType = AccessTools.TypeByName("SFS.Builds.PartGrid") ?? AccessTools.TypeByName("PartGrid");
            if (partGridType == null) return;

            string[] keywords =
            {
                "Add",
                "Remove",
                "Update",
                "Space",
                "Color",
                "Refresh"
            };

            PatchKeywordMethods(
                harmony,
                partGridType,
                keywords,
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridPrefix)),
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(PartGridPostfix)),
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridFinalizer))
            );
        }

        private static void PatchSurfaceConnectionMethods(Harmony harmony)
        {
            if (_surfaceConnectPartsMethod != null)
            {
                try
                {
                    harmony.Patch(
                        _surfaceConnectPartsMethod,
                        postfix: new HarmonyMethod(typeof(OverlapClipPatches), nameof(SurfacesConnectPostfix))
                    );
                }
                catch (Exception ex)
                {
                    Debug.LogWarning("[CompositeParts] Could not patch SurfaceUtility.SurfacesConnect: " + ex.Message);
                }
            }
        }

        private static void PatchKeywordMethods(
            Harmony harmony,
            Type targetType,
            string[] keywords,
            HarmonyMethod prefix,
            HarmonyMethod postfix,
            HarmonyMethod finalizer)
        {
            if (targetType == null) return;

            List<MethodInfo> declared = AccessTools.GetDeclaredMethods(targetType);
            for (int i = 0; i < declared.Count; i++)
            {
                MethodInfo m = declared[i];
                if (m == null || m.IsAbstract || m.ContainsGenericParameters || m.IsSpecialName) continue;

                // Never hook per-frame Unity callbacks or lifecycle hooks
                if (string.Equals(m.Name, "Awake", StringComparison.Ordinal) ||
                    string.Equals(m.Name, "Start", StringComparison.Ordinal) ||
                    string.Equals(m.Name, "Update", StringComparison.Ordinal) ||
                    string.Equals(m.Name, "FixedUpdate", StringComparison.Ordinal) ||
                    string.Equals(m.Name, "LateUpdate", StringComparison.Ordinal) ||
                    string.Equals(m.Name, "OnDestroy", StringComparison.Ordinal) ||
                    string.Equals(m.Name, "OnEnable", StringComparison.Ordinal) ||
                    string.Equals(m.Name, "OnDisable", StringComparison.Ordinal) ||
                    string.Equals(m.Name, "OnGUI", StringComparison.Ordinal))
                {
                    continue;
                }

                for (int k = 0; k < keywords.Length; k++)
                {
                    if (m.Name.IndexOf(keywords[k], StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        try
                        {
                            harmony.Patch(m, prefix: prefix, postfix: postfix, finalizer: finalizer);
                        }
                        catch (Exception ex)
                        {
                            Debug.LogWarning("[CompositeParts] Skipped patch on " + targetType.Name + "." + m.Name + ": " + ex.Message);
                        }
                        break;
                    }
                }
            }
        }

        private static object GetSandboxSettingsObject()
        {
            if (_sandboxMainField == null || _sandboxSettingsField == null || _partClippingField == null)
            {
                return null;
            }

            object main = _sandboxMainField.GetValue(null);
            if (main == null) return null;
            return _sandboxSettingsField.GetValue(main);
        }

        private static bool IsNativePartClippingEnabled()
        {
            object settingsObj = GetSandboxSettingsObject();
            if (settingsObj == null) return false;
            return (bool)_partClippingField.GetValue(settingsObj);
        }

        /// <summary>
        /// Pairwise overlap check bypass: ONLY suppresses collision when at least one of the two parts
        /// is an eligible CompositePart (unless OverlapScope is explicitly set to AllParts).
        /// Non-composite parts overlapping each other are NOT suppressed and still turn gray.
        /// Skips bypass when _inRawOverlapProbe is active so CanPromoteFromInactive can query true geometry.
        /// </summary>
        private static bool PairwiseOverlapPrefix(object[] __args, ref bool __result)
        {
            if (_inRawOverlapProbe) return true;
            if (BuildManager.main == null) return true;
            if (!CompositePartsSettings.Current.AllowOverlapWithoutClippingCheat) return true;
            if (IsNativePartClippingEnabled()) return true;
            if (__args == null || __args.Length < 2) return true;

            if (CompositePartsSettings.Current.OverlapScope == CompositeOverlapScope.AllParts)
            {
                __result = false;
                return false;
            }

            List<Part> partsA = new List<Part>();
            List<Part> partsB = new List<Part>();
            ResolvePartsFromArg(__args[0], partsA);
            ResolvePartsFromArg(__args[1], partsB);

            if (partsA.Count > 0 && partsB.Count > 0)
            {
                bool sawAnyDistinctPair = false;
                for (int i = 0; i < partsA.Count; i++)
                {
                    for (int j = 0; j < partsB.Count; j++)
                    {
                        if (partsA[i] == partsB[j]) continue;
                        sawAnyDistinctPair = true;
                        if (!CompositePartsAPI.ShouldAllowOverlapWithoutCheat(partsA[i], partsB[j]))
                        {
                            return true;
                        }
                    }
                }

                if (sawAnyDistinctPair)
                {
                    __result = false;
                    return false;
                }
                return true;
            }

            bool side0Composite =
                AnyPartOverlapAllowed(partsA) ||
                IsTaggedCompositePolygon(__args[0]);
            bool side1Composite =
                AnyPartOverlapAllowed(partsB) ||
                IsTaggedCompositePolygon(__args[1]);

            if (side0Composite || side1Composite)
            {
                __result = false;
                return false;
            }

            return true;
        }

        private static bool AnyPartOverlapAllowed(List<Part> parts)
        {
            for (int i = 0; i < parts.Count; i++)
            {
                if (IsPartOverlapAllowed(parts[i])) return true;
            }
            return false;
        }

        private static void ResolvePartsFromArg(object arg, List<Part> results)
        {
            if (arg == null) return;

            if (arg is Part p)
            {
                if (!results.Contains(p)) results.Add(p);
                return;
            }

            if (arg is Component c)
            {
                Part found = c.GetComponentInParent<Part>();
                if (found != null && !results.Contains(found)) results.Add(found);
                return;
            }

            if (arg is IEnumerable enumerable && !(arg is string))
            {
                foreach (object item in enumerable)
                {
                    if (item is Part ip)
                    {
                        if (!results.Contains(ip)) results.Add(ip);
                    }
                    else if (item is Component ic)
                    {
                        Part found = ic.GetComponentInParent<Part>();
                        if (found != null && !results.Contains(found)) results.Add(found);
                    }
                }
            }
        }

        private static bool IsTrackedPolygonOrContainerType(Type t)
        {
            if (t == null || _polygonObjectTypes.Count == 0) return false;
            if (t.IsByRef) t = t.GetElementType();
            Type elem = UnwrapContainerElementType(t);
            return elem != null && _polygonObjectTypes.Contains(elem);
        }

        private static void RegisterPolygonObject(object obj)
        {
            if (obj == null) return;
            Type t = obj.GetType();
            if (!t.IsValueType && !(obj is string))
            {
                _compositePolygonTable.GetValue(obj, _ => _compositeMarker);
            }

            if (obj is IEnumerable enumerable && !(obj is string))
            {
                foreach (object item in enumerable)
                {
                    if (item != null && !item.GetType().IsValueType)
                    {
                        _compositePolygonTable.GetValue(item, _ => _compositeMarker);
                    }
                }
            }
        }

        private static bool IsTaggedCompositePolygon(object obj)
        {
            if (obj == null) return false;
            if (!obj.GetType().IsValueType && _compositePolygonTable.TryGetValue(obj, out _)) return true;

            if (obj is IEnumerable enumerable && !(obj is string))
            {
                foreach (object item in enumerable)
                {
                    if (item != null && !item.GetType().IsValueType && _compositePolygonTable.TryGetValue(item, out _))
                    {
                        return true;
                    }
                }
            }
            return false;
        }

        private static void TagAllCompositePolygonsInBuild()
        {
            if (BuildManager.main == null) return;
            try
            {
                CompositePartController[] controllers = BuildManager.main.GetComponentsInChildren<CompositePartController>(true);
                for (int i = 0; i < controllers.Length; i++)
                {
                    if (controllers[i] == null) continue;
                    Part p = controllers[i].RootPart;
                    if (p != null && IsPartOverlapAllowed(p))
                    {
                        TagCompositePartPolygons(p);
                    }
                }

                if (BuildManager.main.buildGrid != null)
                {
                    object activeGrid = AccessTools.Field(typeof(BuildGrid), "activeGrid")?.GetValue(BuildManager.main.buildGrid);
                    object inactiveGrid = AccessTools.Field(typeof(BuildGrid), "inactiveGrid")?.GetValue(BuildManager.main.buildGrid);
                    TagCompositePartsInArray(GetGridParts(activeGrid));
                    TagCompositePartsInArray(GetGridParts(inactiveGrid));
                }

                if (BuildManager.main.holdGrid != null)
                {
                    TagCompositePartsInHoldGrid(BuildManager.main.holdGrid);
                }
            }
            catch
            {
            }
        }

        private static void TagCompositePartsInHoldGrid(HoldGrid holdGrid)
        {
            if (holdGrid == null) return;

            TagCompositePartsInArray(holdGrid.GetComponentsInChildren<Part>(true));

            FieldInfo[] fields = typeof(HoldGrid).GetFields(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
            for (int i = 0; i < fields.Length; i++)
            {
                object val = fields[i].GetValue(holdGrid);
                if (val == null) continue;

                if (val is PartHolder ph)
                {
                    TagCompositePartsInArray(ph.GetArray());
                }
                else if (val is Part[] partArr)
                {
                    TagCompositePartsInArray(partArr);
                }
                else if (val is List<Part> partList)
                {
                    TagCompositePartsInArray(partList.ToArray());
                }
                else if (fields[i].FieldType.Name.IndexOf("PartGrid", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    TagCompositePartsInArray(GetGridParts(val));
                }
            }
        }

        private static void TagCompositePartsInArray(Part[] parts)
        {
            if (parts == null) return;
            for (int i = 0; i < parts.Length; i++)
            {
                Part p = parts[i];
                if (p != null && IsPartOverlapAllowed(p))
                {
                    TagCompositePartPolygons(p);
                }
            }
        }

        public static void TagCompositePartPolygons(Part part)
        {
            if (part == null) return;

            PolygonData[] polys = part.GetComponentsInChildren<PolygonData>(true);
            for (int i = 0; i < polys.Length; i++)
            {
                PolygonData pd = polys[i];
                if (pd == null) continue;

                RegisterPolygonObject(pd);
                TagObjectPolygonMembers(pd, depth: 2);
            }
        }

        private static void TagObjectPolygonMembers(object target, int depth)
        {
            if (target == null || depth <= 0 || _polygonObjectTypes.Count == 0) return;

            Type t = target.GetType();
            FieldInfo[] fields = t.GetFields(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
            for (int f = 0; f < fields.Length; f++)
            {
                if (!IsTrackedPolygonOrContainerType(fields[f].FieldType)) continue;
                object val = fields[f].GetValue(target);
                if (val == null) continue;

                RegisterPolygonObject(val);
                if (depth > 1 && !val.GetType().IsValueType)
                {
                    TagContainerNestedPolygons(val, depth - 1);
                }
            }

            PropertyInfo[] props = t.GetProperties(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
            for (int p = 0; p < props.Length; p++)
            {
                if (!props[p].CanRead || props[p].GetIndexParameters().Length != 0) continue;
                if (!IsTrackedPolygonOrContainerType(props[p].PropertyType)) continue;
                try
                {
                    object val = props[p].GetValue(target, null);
                    if (val == null) continue;

                    RegisterPolygonObject(val);
                    if (depth > 1 && !val.GetType().IsValueType)
                    {
                        TagContainerNestedPolygons(val, depth - 1);
                    }
                }
                catch
                {
                }
            }
        }

        private static void TagContainerNestedPolygons(object obj, int depth)
        {
            if (obj == null || depth <= 0) return;

            if (obj is IEnumerable enumerable && !(obj is string))
            {
                foreach (object item in enumerable)
                {
                    if (item != null && !item.GetType().IsValueType)
                    {
                        TagObjectPolygonMembers(item, depth);
                    }
                }
            }
            else
            {
                TagObjectPolygonMembers(obj, depth);
            }
        }

        /// <summary>
        /// Only flips partClipping temporarily when OverlapScope == AllParts.
        /// When OverlapScope == CompositePartsOnly, partClipping stays FALSE so normal parts
        /// still obey the clipping rules, and PairwiseOverlapPrefix + PromoteEligibleInactiveParts
        /// handle eligible composite overlaps without graying out other parts.
        /// </summary>
        private static void GridPrefix(out bool __state)
        {
            __state = false;

            if (_inPromotePass) return;
            if (!CompositePartsSettings.Current.AllowOverlapWithoutClippingCheat) return;

            if (CompositePartsSettings.Current.OverlapScope == CompositeOverlapScope.CompositePartsOnly)
            {
                TagAllCompositePolygonsInBuild();
                return;
            }

            object settingsObj = GetSandboxSettingsObject();
            if (settingsObj == null) return;

            bool currentClip = (bool)_partClippingField.GetValue(settingsObj);
            if (currentClip) return;

            if (_globalBypassDepth == 0)
            {
                _partClippingField.SetValue(settingsObj, true);
                __state = true;
            }

            _globalBypassDepth++;
        }

        private static void GridFinalizer(bool __state)
        {
            if (_globalBypassDepth > 0)
            {
                _globalBypassDepth--;
            }

            if (__state)
            {
                object settingsObj = GetSandboxSettingsObject();
                if (settingsObj != null)
                {
                    _partClippingField.SetValue(settingsObj, false);
                }
            }
        }

        private static void BuildGridPostfix(object __instance)
        {
            if (__instance is BuildGrid buildGrid)
            {
                PromoteEligibleInactiveParts(buildGrid);
            }
        }

        private static void HoldGridPostfix()
        {
            if (BuildManager.main != null && BuildManager.main.buildGrid != null)
            {
                PromoteEligibleInactiveParts(BuildManager.main.buildGrid);
            }
        }

        private static void PartGridPostfix()
        {
            if (BuildManager.main != null && BuildManager.main.buildGrid != null)
            {
                PromoteEligibleInactiveParts(BuildManager.main.buildGrid);
            }
        }

        /// <summary>
        /// In CompositePartsOnly mode, if vanilla BuildGrid placed a CompositePart (or other normal
        /// parts solely overlapping a CompositePart) into inactiveGrid (gray), promote only those
        /// allowed-overlap parts back to activeGrid while leaving normal overlapping parts gray.
        /// </summary>
        private static void PromoteEligibleInactiveParts(BuildGrid buildGrid)
        {
            if (buildGrid == null || _inPromotePass) return;
            if (!CompositePartsSettings.Current.AllowOverlapWithoutClippingCheat) return;
            if (CompositePartsSettings.Current.OverlapScope != CompositeOverlapScope.CompositePartsOnly) return;
            if (IsNativePartClippingEnabled()) return;

            object activeGrid = AccessTools.Field(typeof(BuildGrid), "activeGrid")?.GetValue(buildGrid);
            object inactiveGrid = AccessTools.Field(typeof(BuildGrid), "inactiveGrid")?.GetValue(buildGrid);
            if (activeGrid == null || inactiveGrid == null) return;

            _inPromotePass = true;
            try
            {
                TagAllCompositePolygonsInBuild();

                Part[] activeParts = GetGridParts(activeGrid);
                Part[] inactiveParts = GetGridParts(inactiveGrid);
                if (inactiveParts.Length == 0) return;

                List<Part> allGridParts = new List<Part>(activeParts.Length + inactiveParts.Length);
                allGridParts.AddRange(activeParts);
                allGridParts.AddRange(inactiveParts);

                List<Part> toPromote = new List<Part>();
                for (int i = 0; i < inactiveParts.Length; i++)
                {
                    Part candidate = inactiveParts[i];
                    if (candidate == null) continue;

                    if (CanPromoteFromInactive(candidate, allGridParts))
                    {
                        toPromote.Add(candidate);
                    }
                }

                if (toPromote.Count == 0) return;

                Part[] promotedArray = toPromote.ToArray();
                MovePartsBetweenGrids(inactiveGrid, activeGrid, promotedArray);

                // Refresh active colors without re-demoting promoted parts
                string[] refreshMethods =
                {
                    "UpdateBuildSpace",
                    "UpdatePartColor",
                    "UpdatePartColors",
                    "UpdateColors",
                    "UpdateInactive",
                    "UpdateParts",
                    "Refresh"
                };

                InvokeZeroArgMethodsByName(activeGrid, refreshMethods);
                InvokeZeroArgMethodsByName(inactiveGrid, refreshMethods);
                InvokeZeroArgMethodsByName(buildGrid, refreshMethods);

                for (int i = 0; i < promotedArray.Length; i++)
                {
                    Part p = promotedArray[i];
                    if (p == null) continue;
                    CompositePartController controller = p.GetComponent<CompositePartController>();
                    if (controller != null)
                    {
                        controller.EnsureVisualsInitialized(refreshMeshesAndSkins: true);
                    }
                }
            }
            catch (Exception ex)
            {
                Debug.LogWarning("[CompositeParts] Failed promoting eligible composite parts from inactiveGrid: " + ex.Message);
            }
            finally
            {
                _inPromotePass = false;
            }
        }

        private static bool CanPromoteFromInactive(Part candidate, List<Part> allParts)
        {
            bool touchesAnyAllowedCompositeOverlap = false;

            for (int i = 0; i < allParts.Count; i++)
            {
                Part other = allParts[i];
                if (other == null || other == candidate) continue;

                if (!DoPartsOverlapInWorld(candidate, other))
                {
                    continue;
                }

                // If candidate has ANY overlap with another part that is NOT allowed by CompositeParts,
                // keep candidate gray in inactiveGrid.
                if (!CompositePartsAPI.ShouldAllowOverlapWithoutCheat(candidate, other))
                {
                    return false;
                }

                touchesAnyAllowedCompositeOverlap = true;
            }

            // Only promote if the grayed part actually overlapped an eligible CompositePart
            // (and had zero disallowed overlaps with normal parts).
            return touchesAnyAllowedCompositeOverlap;
        }

        private static Part[] GetGridParts(object gridObj)
        {
            if (gridObj == null) return Array.Empty<Part>();

            FieldInfo partsHolderField = AccessTools.Field(gridObj.GetType(), "partsHolder");
            object holder = partsHolderField?.GetValue(gridObj);
            if (holder is PartHolder partHolder)
            {
                return partHolder.GetArray() ?? Array.Empty<Part>();
            }
            return Array.Empty<Part>();
        }

        private static void MovePartsBetweenGrids(object inactiveGrid, object activeGrid, Part[] parts)
        {
            if (parts == null || parts.Length == 0) return;

            bool removed = TryInvokeGridPartTransfer(inactiveGrid, new[] { "RemoveParts", "RemovePart" }, parts);
            if (!removed)
            {
                PartHolder inactiveHolder = AccessTools.Field(inactiveGrid.GetType(), "partsHolder")?.GetValue(inactiveGrid) as PartHolder;
                inactiveHolder?.RemoveParts(parts);
            }

            bool added = TryInvokeGridPartTransfer(activeGrid, new[] { "AddParts", "AddPart" }, parts);
            if (!added)
            {
                PartHolder activeHolder = AccessTools.Field(activeGrid.GetType(), "partsHolder")?.GetValue(activeGrid) as PartHolder;
                activeHolder?.AddParts(parts);
            }
        }

        private static bool TryInvokeGridPartTransfer(object gridObj, string[] methodNames, Part[] parts)
        {
            if (gridObj == null || parts == null) return false;

            List<MethodInfo> methods = AccessTools.GetDeclaredMethods(gridObj.GetType());
            for (int n = 0; n < methodNames.Length; n++)
            {
                string targetName = methodNames[n];
                for (int i = 0; i < methods.Count; i++)
                {
                    MethodInfo m = methods[i];
                    if (!string.Equals(m.Name, targetName, StringComparison.Ordinal)) continue;

                    ParameterInfo[] p = m.GetParameters();
                    if (p.Length == 1)
                    {
                        if (p[0].ParameterType == typeof(Part[]))
                        {
                            m.Invoke(gridObj, new object[] { parts });
                            return true;
                        }
                        if (p[0].ParameterType == typeof(List<Part>))
                        {
                            m.Invoke(gridObj, new object[] { new List<Part>(parts) });
                            return true;
                        }
                        if (p[0].ParameterType == typeof(Part))
                        {
                            for (int k = 0; k < parts.Length; k++)
                            {
                                if (parts[k] != null) m.Invoke(gridObj, new object[] { parts[k] });
                            }
                            return true;
                        }
                    }
                    else if (p.Length > 1)
                    {
                        int partParamIndex = -1;
                        bool canInvoke = true;
                        for (int k = 0; k < p.Length; k++)
                        {
                            Type pt = p[k].ParameterType;
                            if (pt == typeof(Part[]) || pt == typeof(List<Part>))
                            {
                                partParamIndex = k;
                            }
                            else if (pt != typeof(bool) && !p[k].IsOptional && !p[k].HasDefaultValue)
                            {
                                canInvoke = false;
                                break;
                            }
                        }

                        if (canInvoke && partParamIndex >= 0)
                        {
                            object[] args = new object[p.Length];
                            for (int k = 0; k < p.Length; k++)
                            {
                                if (k == partParamIndex)
                                {
                                    args[k] = p[k].ParameterType == typeof(List<Part>)
                                        ? (object)new List<Part>(parts)
                                        : parts;
                                }
                                else if (p[k].HasDefaultValue)
                                {
                                    args[k] = p[k].DefaultValue;
                                }
                                else
                                {
                                    args[k] = false;
                                }
                            }

                            m.Invoke(gridObj, args);
                            return true;
                        }
                    }
                }
            }

            return false;
        }

        private static void InvokeZeroArgMethodsByName(object target, params string[] methodNames)
        {
            if (target == null || methodNames == null) return;

            List<MethodInfo> methods = AccessTools.GetDeclaredMethods(target.GetType());
            for (int n = 0; n < methodNames.Length; n++)
            {
                string name = methodNames[n];
                for (int i = 0; i < methods.Count; i++)
                {
                    MethodInfo m = methods[i];
                    if (!string.Equals(m.Name, name, StringComparison.Ordinal)) continue;
                    if (m.GetParameters().Length != 0) continue;

                    try
                    {
                        m.Invoke(target, null);
                    }
                    catch
                    {
                    }
                }
            }
        }

        private static void SurfacesConnectPostfix(object[] __args, ref bool __result)
        {
            if (__result || __args == null || __args.Length < 2) return;
            if (!CompositePartsSettings.Current.AllowOverlapWithoutClippingCheat) return;
            if (!CompositePartsSettings.Current.ConnectSurfacesOnOverlap) return;

            Part partA = __args[0] as Part;
            Part partB = __args[1] as Part;
            if (partA == null || partB == null || partA == partB) return;

            if (!CompositePartsAPI.ShouldConnectSurfacesOnOverlap(partA, partB))
            {
                return;
            }

            if (DoPartsOverlapInWorld(partA, partB))
            {
                __result = true;

                // Populate out float overlap / out Vector2 center if present in signature
                for (int i = 2; i < __args.Length; i++)
                {
                    if (__args[i] is float)
                    {
                        __args[i] = 0.25f;
                    }
                    else if (__args[i] is Vector2)
                    {
                        Vector3 mid = (partA.transform.position + partB.transform.position) * 0.5f;
                        __args[i] = new Vector2(mid.x, mid.y);
                    }
                }
            }
        }

        private static bool DoPartsOverlapInWorld(Part a, Part b)
        {
            if (a == null || b == null) return false;

            _inRawOverlapProbe = true;
            try
            {
                if (_polygonIntersectPartsMethod != null)
                {
                    try
                    {
                        if (TryInvokeBoolIntersection(_polygonIntersectPartsMethod, a, b, out bool partOverlap))
                        {
                            return partOverlap;
                        }
                    }
                    catch
                    {
                    }
                }

                if (_polygonIntersectPolygonDataArrayMethod != null)
                {
                    try
                    {
                        PolygonData[] polyA = GetBuildColliderPolygons(a);
                        PolygonData[] polyB = GetBuildColliderPolygons(b);
                        if (polyA.Length > 0 && polyB.Length > 0 &&
                            TryInvokeBoolIntersection(_polygonIntersectPolygonDataArrayMethod, polyA, polyB, out bool polyOverlap))
                        {
                            return polyOverlap;
                        }
                    }
                    catch
                    {
                    }
                }

                Type collider2DType = AccessTools.TypeByName("UnityEngine.Collider2D");
                PropertyInfo boundsProp = collider2DType != null ? AccessTools.Property(collider2DType, "bounds") : null;
                if (collider2DType != null && boundsProp != null)
                {
                    Component[] collidersA = a.GetComponentsInChildren(collider2DType, false);
                    Component[] collidersB = b.GetComponentsInChildren(collider2DType, false);

                    for (int i = 0; i < collidersA.Length; i++)
                    {
                        Component ca = collidersA[i];
                        if (ca == null) continue;
                        Bounds ba = ShrinkBounds((Bounds)boundsProp.GetValue(ca, null), 0.04f);

                        for (int j = 0; j < collidersB.Length; j++)
                        {
                            Component cb = collidersB[j];
                            if (cb == null) continue;
                            Bounds bb = ShrinkBounds((Bounds)boundsProp.GetValue(cb, null), 0.04f);
                            if (ba.Intersects(bb))
                            {
                                return true;
                            }
                        }
                    }
                }

                Renderer[] renderersA = a.GetComponentsInChildren<Renderer>(false);
                Renderer[] renderersB = b.GetComponentsInChildren<Renderer>(false);
                for (int i = 0; i < renderersA.Length; i++)
                {
                    Renderer ra = renderersA[i];
                    if (ra == null) continue;
                    Bounds ba = ShrinkBounds(ra.bounds, 0.04f);

                    for (int j = 0; j < renderersB.Length; j++)
                    {
                        Renderer rb = renderersB[j];
                        if (rb == null) continue;
                        Bounds bb = ShrinkBounds(rb.bounds, 0.04f);
                        if (ba.Intersects(bb))
                        {
                            return true;
                        }
                    }
                }

                return false;
            }
            finally
            {
                _inRawOverlapProbe = false;
            }
        }

        private static bool TryInvokeBoolIntersection(MethodInfo method, object arg0, object arg1, out bool result)
        {
            result = false;
            if (method == null) return false;

            ParameterInfo[] p = method.GetParameters();
            if (p.Length < 2) return false;

            object[] args = new object[p.Length];
            args[0] = arg0;
            args[1] = arg1;

            for (int i = 2; i < p.Length; i++)
            {
                if (i == 2 && p[i].ParameterType == typeof(float))
                {
                    args[i] = -0.08f;
                }
                else if (p[i].HasDefaultValue)
                {
                    args[i] = p[i].DefaultValue;
                }
                else if (p[i].IsOptional)
                {
                    args[i] = Type.Missing;
                }
                else
                {
                    return false;
                }
            }

            object res = method.Invoke(null, args);
            if (res is bool bRes)
            {
                result = bRes;
                return true;
            }
            return false;
        }

        private static PolygonData[] GetBuildColliderPolygons(Part part)
        {
            if (part == null) return Array.Empty<PolygonData>();

            PolygonData[] all = part.GetComponentsInChildren<PolygonData>(false);
            if (all == null || all.Length == 0) return Array.Empty<PolygonData>();

            FieldInfo buildColliderField = AccessTools.Field(typeof(PolygonData), "BuildCollider");
            PropertyInfo buildColliderProp = buildColliderField == null ? AccessTools.Property(typeof(PolygonData), "BuildCollider") : null;
            if (buildColliderField == null && buildColliderProp == null)
            {
                return all;
            }

            List<PolygonData> filtered = new List<PolygonData>(all.Length);
            for (int i = 0; i < all.Length; i++)
            {
                PolygonData pd = all[i];
                if (pd == null) continue;

                bool isBuild = true;
                if (buildColliderField != null && buildColliderField.FieldType == typeof(bool))
                {
                    isBuild = (bool)buildColliderField.GetValue(pd);
                }
                else if (buildColliderProp != null && buildColliderProp.PropertyType == typeof(bool))
                {
                    isBuild = (bool)buildColliderProp.GetValue(pd, null);
                }

                if (isBuild)
                {
                    filtered.Add(pd);
                }
            }

            return filtered.Count > 0 ? filtered.ToArray() : all;
        }

        private static Bounds ShrinkBounds(Bounds bounds, float margin)
        {
            Vector3 size = bounds.size;
            size.x = Mathf.Max(0.005f, size.x - margin);
            size.y = Mathf.Max(0.005f, size.y - margin);
            bounds.size = size;
            return bounds;
        }

        private static bool IsPartOverlapAllowed(Part part)
        {
            if (part == null) return false;

            CompositePartDefinition def;
            return CompositePartsAPI.TryGetDefinition(part, out def) &&
                   def != null &&
                   def.AllowOverlapWithoutClippingCheat;
        }
    }
}
