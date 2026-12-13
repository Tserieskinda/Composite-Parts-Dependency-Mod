using System;
using System.Collections.Generic;
using System.Reflection;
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
        private static MethodInfo _surfaceConnectPartsMethod;

        [ThreadStatic]
        private static int _globalBypassDepth;

        [ThreadStatic]
        private static bool _inPromotePass;

        public static void Apply(Harmony harmony)
        {
            if (_applied || harmony == null) return;
            _applied = true;

            ResolveSandboxFields();
            ResolveGeometryHelpers();

            PatchPairwiseOverlapMethods(harmony);
            PatchBuildGridMethods(harmony);
            PatchHoldGridMethods(harmony);
            PatchPartGridMethods(harmony);
            PatchSurfaceConnectionMethods(harmony);

            Debug.Log("[CompositeParts] OverlapClipPatches initialized (default scope: " +
                      CompositePartsSettings.Current.OverlapScope + ").");
        }

        public static void RefreshBuildGridVisuals()
        {
            if (BuildManager.main == null || BuildManager.main.buildGrid == null) return;

            try
            {
                object grid = BuildManager.main.buildGrid;
                MethodInfo updateSpace = AccessTools.Method(grid.GetType(), "UpdateBuildSpace")
                    ?? AccessTools.Method(grid.GetType(), "UpdateParts")
                    ?? AccessTools.Method(grid.GetType(), "OnPartsChanged");
                updateSpace?.Invoke(grid, null);
            }
            catch (Exception ex)
            {
                Debug.LogWarning("[CompositeParts] Failed refreshing BuildGrid visuals: " + ex.Message);
            }
        }

        private static void ResolveSandboxFields()
        {
            _sandboxSettingsType =
                AccessTools.TypeByName("SFS.World.SandboxSettings") ??
                AccessTools.TypeByName("SandboxSettings");

            if (_sandboxSettingsType == null) return;

            _sandboxMainField = AccessTools.Field(_sandboxSettingsType, "main");
            _sandboxSettingsField = AccessTools.Field(_sandboxSettingsType, "settings");
            if (_sandboxSettingsField != null)
            {
                _partClippingField = AccessTools.Field(_sandboxSettingsField.FieldType, "partClipping");
            }
        }

        private static void ResolveGeometryHelpers()
        {
            Type partUtility = AccessTools.TypeByName("SFS.Parts.Part_Utility") ?? AccessTools.TypeByName("Part_Utility");
            if (partUtility != null)
            {
                MethodInfo[] methods = partUtility.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static);
                for (int i = 0; i < methods.Length; i++)
                {
                    MethodInfo m = methods[i];
                    if (m.ReturnType != typeof(bool)) continue;
                    ParameterInfo[] p = m.GetParameters();
                    if (p.Length >= 2 && p[0].ParameterType == typeof(Part) && p[1].ParameterType == typeof(Part))
                    {
                        if (m.Name.IndexOf("Overlap", StringComparison.OrdinalIgnoreCase) >= 0 ||
                            m.Name.IndexOf("Intersect", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            _polygonIntersectPartsMethod = m;
                            break;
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

        private static void PatchPairwiseOverlapMethods(Harmony harmony)
        {
            string[] typeNames =
            {
                "SFS.Parts.Part_Utility",
                "Part_Utility",
                "SFS.Parts.Modules.PolygonData",
                "PolygonData",
                "SFS.Parts.Modules.Polygon_Utility",
                "Polygon_Utility"
            };

            HashSet<Type> seenTypes = new HashSet<Type>();
            for (int t = 0; t < typeNames.Length; t++)
            {
                Type target = AccessTools.TypeByName(typeNames[t]);
                if (target == null || !seenTypes.Add(target)) continue;

                List<MethodInfo> declared = AccessTools.GetDeclaredMethods(target);
                for (int i = 0; i < declared.Count; i++)
                {
                    MethodInfo m = declared[i];
                    if (m == null || m.IsAbstract || m.ContainsGenericParameters) continue;
                    if (m.ReturnType != typeof(bool)) continue;

                    bool isOverlapName =
                        m.Name.IndexOf("Overlap", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        m.Name.IndexOf("Intersect", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        m.Name.IndexOf("Collide", StringComparison.OrdinalIgnoreCase) >= 0;
                    if (!isOverlapName) continue;

                    ParameterInfo[] parameters = m.GetParameters();
                    if (parameters.Length < 2) continue;

                    bool isPartPair = parameters[0].ParameterType == typeof(Part) && parameters[1].ParameterType == typeof(Part);
                    bool isPolygonDataPair =
                        parameters[0].ParameterType == typeof(PolygonData) &&
                        parameters[1].ParameterType == typeof(PolygonData);

                    if (!isPartPair && !isPolygonDataPair) continue;

                    try
                    {
                        harmony.Patch(
                            m,
                            prefix: new HarmonyMethod(typeof(OverlapClipPatches), nameof(PairwiseOverlapPrefix))
                        );
                    }
                    catch (Exception ex)
                    {
                        Debug.LogWarning("[CompositeParts] Skipped pairwise overlap patch on " + target.Name + "." + m.Name + ": " + ex.Message);
                    }
                }
            }
        }

        private static void PatchBuildGridMethods(Harmony harmony)
        {
            string[] targetNames =
            {
                "AddParts",
                "RemoveParts",
                "UpdateBuildSpace",
                "UpdatePartColor",
                "UpdateInactive",
                "CheckOverlap",
                "IsOverlapping",
                "HasOverlap"
            };

            PatchNamedMethods(
                harmony,
                typeof(BuildGrid),
                targetNames,
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridPrefix)),
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(BuildGridPostfix)),
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridFinalizer))
            );
        }

        private static void PatchHoldGridMethods(Harmony harmony)
        {
            string[] targetNames =
            {
                "EndHold",
                "ConfirmTakeParts",
                "TakePart",
                "StartImport",
                "OnInputEnd",
                "UpdateHold",
                "CheckOverlap",
                "HasOverlap"
            };

            PatchNamedMethods(
                harmony,
                typeof(HoldGrid),
                targetNames,
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridPrefix)),
                null,
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridFinalizer))
            );
        }

        private static void PatchPartGridMethods(Harmony harmony)
        {
            Type partGridType = AccessTools.TypeByName("SFS.Builds.PartGrid") ?? AccessTools.TypeByName("PartGrid");
            if (partGridType == null) return;

            string[] targetNames =
            {
                "AddParts",
                "RemoveParts",
                "UpdateBuildSpace",
                "UpdateParts",
                "UpdatePartColor"
            };

            PatchNamedMethods(
                harmony,
                partGridType,
                targetNames,
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridPrefix)),
                null,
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

        private static void PatchNamedMethods(
            Harmony harmony,
            Type targetType,
            string[] names,
            HarmonyMethod prefix,
            HarmonyMethod postfix,
            HarmonyMethod finalizer)
        {
            if (targetType == null) return;

            List<MethodInfo> declared = AccessTools.GetDeclaredMethods(targetType);
            for (int i = 0; i < declared.Count; i++)
            {
                MethodInfo m = declared[i];
                if (m == null || m.IsAbstract || m.ContainsGenericParameters) continue;

                for (int n = 0; n < names.Length; n++)
                {
                    if (string.Equals(m.Name, names[n], StringComparison.Ordinal))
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
        /// </summary>
        private static bool PairwiseOverlapPrefix(object[] __args, ref bool __result)
        {
            if (BuildManager.main == null) return true;
            if (!CompositePartsSettings.Current.AllowOverlapWithoutClippingCheat) return true;
            if (IsNativePartClippingEnabled()) return true;
            if (__args == null || __args.Length < 2) return true;

            Part partA = ResolvePartFromArg(__args[0]);
            Part partB = ResolvePartFromArg(__args[1]);
            if (partA == null || partB == null || partA == partB) return true;

            if (CompositePartsAPI.ShouldAllowOverlapWithoutCheat(partA, partB))
            {
                __result = false;
                return false;
            }

            return true;
        }

        private static Part ResolvePartFromArg(object arg)
        {
            if (arg is Part p) return p;
            if (arg is Component c) return c.GetComponentInParent<Part>();
            return null;
        }

        /// <summary>
        /// Only flips partClipping temporarily when OverlapScope == AllParts.
        /// When OverlapScope == CompositePartsOnly, partClipping stays FALSE so normal parts
        /// still obey the clipping rules, and BuildGridPostfix promotes eligible composite overlaps.
        /// </summary>
        private static void GridPrefix(out bool __state)
        {
            __state = false;

            if (!CompositePartsSettings.Current.AllowOverlapWithoutClippingCheat) return;
            if (CompositePartsSettings.Current.OverlapScope != CompositeOverlapScope.AllParts) return;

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

        /// <summary>
        /// In CompositePartsOnly mode, if vanilla BuildGrid placed a CompositePart (or the base part
        /// solely overlapping that CompositePart) into inactiveGrid (gray), promote only those
        /// allowed-overlap parts back to activeGrid while leaving normal overlapping parts gray.
        /// </summary>
        private static void BuildGridPostfix(object __instance)
        {
            if (_inPromotePass) return;
            if (!CompositePartsSettings.Current.AllowOverlapWithoutClippingCheat) return;
            if (CompositePartsSettings.Current.OverlapScope != CompositeOverlapScope.CompositePartsOnly) return;
            if (IsNativePartClippingEnabled()) return;

            if (!(__instance is BuildGrid buildGrid)) return;

            object activeGrid = AccessTools.Field(typeof(BuildGrid), "activeGrid")?.GetValue(buildGrid);
            object inactiveGrid = AccessTools.Field(typeof(BuildGrid), "inactiveGrid")?.GetValue(buildGrid);
            if (activeGrid == null || inactiveGrid == null) return;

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

            _inPromotePass = true;
            try
            {
                Part[] promotedArray = toPromote.ToArray();
                InvokePartGridMethod(inactiveGrid, "RemoveParts", promotedArray);
                InvokePartGridMethod(activeGrid, "AddParts", promotedArray);

                // Refresh active colors without re-demoting promoted parts
                InvokePartGridMethod(activeGrid, "UpdateBuildSpace", null);
                InvokePartGridMethod(inactiveGrid, "UpdateBuildSpace", null);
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

        private static void InvokePartGridMethod(object gridObj, string methodName, Part[] parts)
        {
            if (gridObj == null) return;

            List<MethodInfo> methods = AccessTools.GetDeclaredMethods(gridObj.GetType());
            for (int i = 0; i < methods.Count; i++)
            {
                MethodInfo m = methods[i];
                if (!string.Equals(m.Name, methodName, StringComparison.Ordinal)) continue;

                ParameterInfo[] p = m.GetParameters();
                if (parts == null && p.Length == 0)
                {
                    m.Invoke(gridObj, null);
                    return;
                }

                if (parts != null && p.Length == 1)
                {
                    if (p[0].ParameterType == typeof(Part[]))
                    {
                        m.Invoke(gridObj, new object[] { parts });
                        return;
                    }
                    if (p[0].ParameterType == typeof(List<Part>))
                    {
                        m.Invoke(gridObj, new object[] { new List<Part>(parts) });
                        return;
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
            if (_polygonIntersectPartsMethod != null)
            {
                try
                {
                    ParameterInfo[] p = _polygonIntersectPartsMethod.GetParameters();
                    if (p.Length == 2)
                    {
                        object res = _polygonIntersectPartsMethod.Invoke(null, new object[] { a, b });
                        if (res is bool bRes) return bRes;
                    }
                }
                catch
                {
                    // Fall back to Collider2D / Renderer bounds check below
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
                    Bounds ba = (Bounds)boundsProp.GetValue(ca, null);
                    ba.Expand(-0.02f);

                    for (int j = 0; j < collidersB.Length; j++)
                    {
                        Component cb = collidersB[j];
                        if (cb == null) continue;
                        Bounds bb = (Bounds)boundsProp.GetValue(cb, null);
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
                Bounds ba = ra.bounds;
                ba.Expand(-0.02f);

                for (int j = 0; j < renderersB.Length; j++)
                {
                    Renderer rb = renderersB[j];
                    if (rb == null) continue;
                    if (ba.Intersects(rb.bounds))
                    {
                        return true;
                    }
                }
            }

            return false;
        }

        private static bool IsPartOverlapAllowed(Part part)
        {
            if (part == null) return false;

            CompositePartDefinition def;
            if (CompositePartsAPI.TryGetDefinition(part.name, out def) && def != null)
            {
                return def.AllowOverlapWithoutClippingCheat;
            }

            CompositePartController controller = part.GetComponent<CompositePartController>();
            return controller != null && controller.Definition != null && controller.Definition.AllowOverlapWithoutClippingCheat;
        }
    }
}
