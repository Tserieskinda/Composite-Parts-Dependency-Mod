using System;
using System.Collections.Generic;
using System.Reflection;
using CompositeParts.API;
using CompositeParts.Core;
using HarmonyLib;
using SFS.Builds;
using SFS.Career;
using SFS.Parts;
using SFS.Parts.Modules;
using SFS.World;
using UnityEngine;

namespace CompositeParts.Patches
{
    [HarmonyPatch(typeof(PartsLoader), "Awake")]
    internal static class PartsLoader_Awake_Patch
    {
        [HarmonyPostfix]
        private static void Postfix()
        {
            CompositePartFactory.EnsurePartsRegistered();
        }
    }

    [HarmonyPatch(typeof(PickGridUI), "Initialize")]
    internal static class PickGridUI_Initialize_Patch
    {
        [HarmonyPrefix]
        private static void Prefix()
        {
            CompositePartFactory.EnsurePartsRegistered();
        }
    }

    [HarmonyPatch(typeof(CareerState), "HasPart", new Type[] { typeof(Part) })]
    internal static class CareerState_HasPart_Patch
    {
        [HarmonyPostfix]
        private static void Postfix(Part part, ref bool __result)
        {
            if (__result || part == null) return;

            CompositePartDefinition def;
            if (CompositePartsAPI.TryGetDefinition(part, out def))
            {
                if (def.IsUnlockedPredicate == null || def.IsUnlockedPredicate(def))
                {
                    __result = true;
                }
            }
        }
    }

    [HarmonyPatch(typeof(StagingDrawer), "CanStagePart")]
    internal static class StagingDrawer_CanStagePart_Patch
    {
        [HarmonyPostfix]
        private static void Postfix(Part part, ref bool __result)
        {
            if (__result || part == null) return;

            CompositePartDefinition def;
            if (CompositePartsAPI.TryGetDefinition(part, out def) &&
                def.Stageable &&
                !part.HasModule<CannotStageModule>())
            {
                __result = true;
            }
        }
    }

    internal static class CrewedCompositeMenuGuard
    {
        internal static bool AllowMenuOpen;
        internal static int SuppressMenuUntilFrame = -1;

        internal static bool ShouldBlockMenu(CrewModule crew)
        {
            if (crew == null) return false;
            if (BuildManager.main != null) return false;
            if (AllowMenuOpen) return false;
            return crew.GetComponent<CompositePartController>() != null;
        }
    }

    [HarmonyPatch(typeof(CrewModule), "OpenPartMenu", new Type[] { typeof(bool) })]
    internal static class CrewModule_OpenPartMenu_CompositeGuard_Patch
    {
        [HarmonyPrefix]
        [HarmonyPriority(Priority.First)]
        private static bool Prefix(CrewModule __instance)
        {
            return !CrewedCompositeMenuGuard.ShouldBlockMenu(__instance);
        }
    }

    [HarmonyPatch(typeof(CrewModule), "OpenPartMenu_Seats")]
    internal static class CrewModule_OpenPartMenu_Seats_CompositeGuard_Patch
    {
        [HarmonyPrefix]
        [HarmonyPriority(Priority.First)]
        private static bool Prefix(CrewModule __instance)
        {
            return !CrewedCompositeMenuGuard.ShouldBlockMenu(__instance);
        }
    }

    [HarmonyPatch(typeof(Rocket), "UseParts")]
    internal static class Rocket_UseParts_Patch
    {
        [HarmonyPrefix]
        [HarmonyPriority(Priority.First)]
        private static void Prefix(bool fromStaging, ValueTuple<Part, PolygonData>[] regions)
        {
            if (fromStaging || regions == null || BuildManager.main != null) return;
            int frame = Time.frameCount;
            for (int i = 0; i < regions.Length; i++)
            {
                Part part = regions[i].Item1;
                PolygonData polygon = regions[i].Item2;
                if (part == null) continue;
                CompositePartController controller = part.GetComponent<CompositePartController>();
                if (controller != null && part.GetComponent<CrewModule>() != null)
                {
                    // Fire composite activation immediately on left-click in case AstronautMod's
                    // Mouse0 binding returns false and skips Postfix; LastUseFrame deduplicates Postfix.
                    if (controller.LastUseFrame != frame)
                    {
                        controller.LastUseFrame = frame;
                        controller.OnCompositeUsed(null, polygon, fromStaging: false);
                    }
                    CrewedCompositeMenuGuard.SuppressMenuUntilFrame = frame;
                }
            }
        }

        [HarmonyPostfix]
        private static void Postfix(bool fromStaging, ValueTuple<Part, PolygonData>[] regions, UsePartData[] __result)
        {
            if (regions == null) return;
            int frame = Time.frameCount;
            for (int i = 0; i < regions.Length; i++)
            {
                Part part = regions[i].Item1;
                PolygonData polygon = regions[i].Item2;
                if (part == null) continue;
                CompositePartController controller = part.GetComponent<CompositePartController>();
                if (controller != null)
                {
                    if (!fromStaging && controller.LastUseFrame == frame) continue;
                    controller.LastUseFrame = frame;
                    UsePartData data = (__result != null && i < __result.Length) ? __result[i] : null;
                    controller.OnCompositeUsed(data, polygon, fromStaging);
                }
            }
        }
    }

    internal static class RuntimeVisualPatches
    {
        private static bool _applied;

        public static void Apply(Harmony harmony)
        {
            if (_applied || harmony == null) return;
            _applied = true;

            PatchPartInitializationMethods(harmony);
            PatchPartsLoaderCreatePart(harmony);
        }

        private static void PatchPartInitializationMethods(Harmony harmony)
        {
            List<MethodInfo> declared = AccessTools.GetDeclaredMethods(typeof(Part));
            HarmonyMethod prefix = new HarmonyMethod(typeof(RuntimeVisualPatches), nameof(PartInitializePrefix));
            HarmonyMethod postfix = new HarmonyMethod(typeof(RuntimeVisualPatches), nameof(PartInitializePostfix));

            for (int i = 0; i < declared.Count; i++)
            {
                MethodInfo m = declared[i];
                if (m == null || m.IsAbstract || m.ContainsGenericParameters) continue;

                if (string.Equals(m.Name, "Initialize_Part", StringComparison.Ordinal) ||
                    string.Equals(m.Name, "Initialize", StringComparison.Ordinal))
                {
                    try
                    {
                        harmony.Patch(m, prefix: prefix, postfix: postfix);
                    }
                    catch (Exception ex)
                    {
                        Debug.LogWarning("[CompositeParts] Skipped Part." + m.Name + " patch: " + ex.Message);
                    }
                }
            }
        }

        private static void PatchPartsLoaderCreatePart(Harmony harmony)
        {
            List<MethodInfo> declared = AccessTools.GetDeclaredMethods(typeof(PartsLoader));
            HarmonyMethod postfix = new HarmonyMethod(typeof(RuntimeVisualPatches), nameof(CreatePartPostfix));

            for (int i = 0; i < declared.Count; i++)
            {
                MethodInfo m = declared[i];
                if (m == null || m.IsAbstract || m.ContainsGenericParameters) continue;
                if (!typeof(Part).IsAssignableFrom(m.ReturnType)) continue;

                if (m.Name.IndexOf("CreatePart", StringComparison.Ordinal) >= 0)
                {
                    try
                    {
                        harmony.Patch(m, postfix: postfix);
                    }
                    catch (Exception ex)
                    {
                        Debug.LogWarning("[CompositeParts] Skipped PartsLoader." + m.Name + " patch: " + ex.Message);
                    }
                }
            }
        }

        private static void PartInitializePrefix(Part __instance)
        {
            if (__instance == null) return;
            CompositePartController controller = __instance.GetComponent<CompositePartController>();
            if (controller != null)
            {
                controller.EnsureVariablesAndOrientationApplied();
            }
        }

        private static void PartInitializePostfix(Part __instance)
        {
            if (__instance == null) return;
            CompositePartController controller = __instance.GetComponent<CompositePartController>();
            if (controller != null)
            {
                controller.EnsureVisualsInitialized(refreshMeshesAndSkins: true);
            }
        }

        private static void CreatePartPostfix(Part __result)
        {
            if (__result == null) return;
            CompositePartController controller = __result.GetComponent<CompositePartController>();
            if (controller != null)
            {
                controller.EnsureVisualsInitialized(refreshMeshesAndSkins: true);
            }
        }
    }

    [HarmonyPatch(typeof(RocketManager), "SpawnBlueprint")]
    internal static class RocketManager_SpawnBlueprint_Patch
    {
        [HarmonyPostfix]
        private static void Postfix()
        {
            Rocket active = PlayerController.main != null ? PlayerController.main.player.Value as Rocket : null;
            if (active == null || active.partHolder == null) return;

            Part[] parts = active.partHolder.GetArray();
            for (int i = 0; i < parts.Length; i++)
            {
                Part p = parts[i];
                if (p == null) continue;

                CompositePartDefinition def;
                if (CompositePartsAPI.TryGetDefinition(p, out def))
                {
                    CompositePartController controller = p.GetComponent<CompositePartController>();
                    if (controller == null)
                    {
                        controller = p.gameObject.AddComponent<CompositePartController>();
                        controller.Initialize(def, p);
                    }
                    else
                    {
                        controller.EnsureInitialized();
                    }

                    controller.EnsureVisualsInitialized(refreshMeshesAndSkins: true);
                }
            }
        }
    }
}
