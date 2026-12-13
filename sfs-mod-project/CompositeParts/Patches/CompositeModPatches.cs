using System;
using CompositeParts.API;
using CompositeParts.Core;
using HarmonyLib;
using SFS.Builds;
using SFS.Career;
using SFS.Parts;
using SFS.Parts.Modules;
using SFS.World;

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
            if (CompositePartsAPI.TryGetDefinition(part.name, out def))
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
            if (CompositePartsAPI.TryGetDefinition(part.name, out def) &&
                def.Stageable &&
                !part.HasModule<CannotStageModule>())
            {
                __result = true;
            }
        }
    }

    [HarmonyPatch(typeof(Rocket), "UseParts")]
    internal static class Rocket_UseParts_Patch
    {
        [HarmonyPostfix]
        private static void Postfix(bool fromStaging, ValueTuple<Part, PolygonData>[] regions, UsePartData[] __result)
        {
            if (regions == null) return;

            for (int i = 0; i < regions.Length; i++)
            {
                Part part = regions[i].Item1;
                PolygonData polygon = regions[i].Item2;
                if (part == null) continue;

                CompositePartController controller = part.GetComponent<CompositePartController>();
                if (controller != null)
                {
                    UsePartData data = (__result != null && i < __result.Length) ? __result[i] : null;
                    controller.OnCompositeUsed(data, polygon, fromStaging);
                }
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
                if (CompositePartsAPI.TryGetDefinition(p.name, out def))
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
                }
            }
        }
    }
}
