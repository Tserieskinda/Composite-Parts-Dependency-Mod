using System;
using System.Collections;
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
    /// Allows overlapping/stacked parts in the VAB to stay full-color (not turn gray)
    /// and still connect surfaces while the Part Clipping cheat remains turned OFF.
    /// Uses dynamic Harmony method resolution for compatibility across SFS 1.5.9 - 1.7.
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
        private static int _bypassDepth;

        public static void Apply(Harmony harmony)
        {
            if (_applied || harmony == null) return;
            _applied = true;

            ResolveSandboxFields();
            ResolveGeometryHelpers();

            PatchBuildGridMethods(harmony);
            PatchHoldGridMethods(harmony);
            PatchPartGridMethods(harmony);
            PatchSurfaceConnectionMethods(harmony);

            Debug.Log("[CompositeParts] OverlapClipPatches initialized.");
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

            PatchNamedMethods(harmony, typeof(BuildGrid), targetNames,
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridPrefix)),
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridFinalizer)));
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

            PatchNamedMethods(harmony, typeof(HoldGrid), targetNames,
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridPrefix)),
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridFinalizer)));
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

            PatchNamedMethods(harmony, partGridType, targetNames,
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridPrefix)),
                new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridFinalizer)));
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

            // Also patch JointGroup.RecreateJoints / AddJoints if present so stacked parts attach in flight
            Type jointGroupType = AccessTools.TypeByName("SFS.World.JointGroup") ?? AccessTools.TypeByName("JointGroup");
            if (jointGroupType != null)
            {
                string[] jointMethods = { "RecreateJoints", "CreateJoints" };
                PatchNamedMethods(harmony, jointGroupType, jointMethods,
                    new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridPrefix)),
                    new HarmonyMethod(typeof(OverlapClipPatches), nameof(GridFinalizer)));
            }
        }

        private static void PatchNamedMethods(
            Harmony harmony,
            Type targetType,
            string[] names,
            HarmonyMethod prefix,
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
                            harmony.Patch(m, prefix: prefix, finalizer: finalizer);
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

        private static void GridPrefix(object __instance, object[] __args, out bool __state)
        {
            __state = false;

            if (!CompositePartsSettings.Current.AllowOverlapWithoutClippingCheat)
            {
                return;
            }

            object settingsObj = GetSandboxSettingsObject();
            if (settingsObj == null) return;

            bool currentClip = (bool)_partClippingField.GetValue(settingsObj);
            if (currentClip)
            {
                // Native Part Clipping cheat is already ON; nothing to override.
                return;
            }

            if (CompositePartsSettings.Current.OverlapScope == CompositeOverlapScope.CompositePartsOnly &&
                !ContainsEligibleCompositePart(__instance, __args))
            {
                return;
            }

            if (_bypassDepth == 0)
            {
                _partClippingField.SetValue(settingsObj, true);
                __state = true;
            }

            _bypassDepth++;
        }

        private static void GridFinalizer(bool __state)
        {
            if (_bypassDepth > 0)
            {
                _bypassDepth--;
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

        private static bool ContainsEligibleCompositePart(object instance, object[] args)
        {
            if (args != null)
            {
                for (int i = 0; i < args.Length; i++)
                {
                    if (InspectObjectForCompositePart(args[i])) return true;
                }
            }

            if (instance is BuildGrid buildGrid)
            {
                object activeGrid = AccessTools.Field(typeof(BuildGrid), "activeGrid")?.GetValue(buildGrid);
                if (activeGrid != null && GridHasEligibleComposite(activeGrid)) return true;
            }

            if (BuildManager.main != null)
            {
                object holdGrid = AccessTools.Field(typeof(BuildManager), "holdGrid")?.GetValue(BuildManager.main);
                if (holdGrid != null && GridHasEligibleComposite(holdGrid)) return true;
            }

            return false;
        }

        private static bool GridHasEligibleComposite(object gridObj)
        {
            if (gridObj == null) return false;

            FieldInfo partsHolderField = AccessTools.Field(gridObj.GetType(), "partsHolder");
            object holder = partsHolderField?.GetValue(gridObj);
            if (holder is PartHolder partHolder)
            {
                Part[] parts = partHolder.GetArray();
                for (int i = 0; i < parts.Length; i++)
                {
                    if (IsPartOverlapAllowed(parts[i])) return true;
                }
            }
            return false;
        }

        private static bool InspectObjectForCompositePart(object arg)
        {
            if (arg == null) return false;
            if (arg is Part singlePart) return IsPartOverlapAllowed(singlePart);

            if (arg is IEnumerable enumerable && !(arg is string))
            {
                foreach (object item in enumerable)
                {
                    if (item is Part p && IsPartOverlapAllowed(p)) return true;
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
