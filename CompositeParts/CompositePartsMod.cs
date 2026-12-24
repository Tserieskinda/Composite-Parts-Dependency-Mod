using System;
using System.Collections.Generic;
using System.IO;
using HarmonyLib;
using ModLoader;
using ModLoader.Helpers;
using CompositeParts.API;
using CompositeParts.Core;
using CompositeParts.Patches;
using UnityEngine;

namespace CompositeParts
{
    /// <summary>
    /// Entry point for the CompositeParts dependency mod.
    /// Other SFS mods declare "CompositeParts" in their Dependencies dictionary
    /// and register blueprint-backed custom parts via CompositePartsAPI.
    /// </summary>
    public class CompositePartsMod : Mod
    {
        public static CompositePartsMod Main { get; private set; }

        public override string ModNameID => "CompositeParts";
        public override string DisplayName => "Composite Parts Dependency";
        public override string Author => "CompositeParts SDK";
        public override string MinimumGameVersionNecessary => "1.5.9";
        public override string ModVersion => "1.1.2";
        public override string Description => "Dependency mod that compiles connected BP-edited blueprints into single dynamic custom parts for other mods.";

        private readonly Dictionary<string, string> _dependencies = new Dictionary<string, string>();
        public override Dictionary<string, string> Dependencies => _dependencies;
        public override Action LoadKeybindings => Settings.Setup;

        private Harmony _harmony;

        public override void Early_Load()
        {
            Main = this;

            CompositePartsSettings.Load();

            _harmony = new Harmony(ModNameID);
            ApplyAllPatchesSafe(_harmony);
            RuntimeVisualPatches.Apply(_harmony);
            OverlapClipPatches.Apply(_harmony);

            SceneHelper.OnBuildSceneLoaded += OnBuildSceneLoaded;
            SceneHelper.OnWorldSceneLoaded += OnWorldSceneLoaded;
            SceneHelper.OnHomeSceneLoaded += OnHomeSceneLoaded;

            Debug.Log("[CompositeParts] Early_Load initialized and Harmony patches applied.");
        }

        private static void ApplyAllPatchesSafe(Harmony harmony)
        {
            foreach (Type type in AccessTools.GetTypesFromAssembly(typeof(CompositePartsMod).Assembly))
            {
                try
                {
                    if (HarmonyMethodExtensions.GetFromType(type).Count == 0 &&
                        type.GetCustomAttributes(typeof(HarmonyPatch), true).Length == 0)
                    {
                        continue;
                    }
                    harmony.CreateClassProcessor(type).Patch();
                }
                catch (Exception ex)
                {
                    Debug.LogWarning("[CompositeParts] Skipped Harmony patch class '" + type.FullName + "': " + ex.Message);
                }
            }
        }

        public override void Load()
        {
            CompositePartsSettings.Load();
            LoadLocalPackDefinitions();
            CompositePartFactory.EnsurePartsRegistered();
            Debug.Log("[CompositeParts] Load complete. Registered composite parts: " + CompositePartsAPI.Count);
        }

        private void LoadLocalPackDefinitions()
        {
            if (string.IsNullOrEmpty(ModFolder))
            {
                return;
            }

            string defsDir = Path.Combine(ModFolder, "Definitions");
            if (!Directory.Exists(defsDir))
            {
                Directory.CreateDirectory(defsDir);
                return;
            }

            string[] files = Directory.GetFiles(defsDir, "*.composite.json", SearchOption.AllDirectories);
            foreach (string file in files)
            {
                try
                {
                    string json = File.ReadAllText(file);
                    CompositePackManifest manifest = Newtonsoft.Json.JsonConvert.DeserializeObject<CompositePackManifest>(json);
                    if (manifest == null || string.IsNullOrEmpty(manifest.PartId))
                    {
                        continue;
                    }

                    string bpPath = Path.IsPathRooted(manifest.BlueprintFile)
                        ? manifest.BlueprintFile
                        : Path.Combine(Path.GetDirectoryName(file) ?? defsDir, manifest.BlueprintFile);

                    if (File.Exists(bpPath))
                    {
                        CompositePartsAPI.RegisterFromBlueprintFile(
                            manifest.OwnerModId ?? ModNameID,
                            manifest.PartId,
                            bpPath,
                            manifest.ToOptions()
                        );
                    }
                }
                catch (Exception ex)
                {
                    Debug.LogError("[CompositeParts] Failed loading definition '" + file + "': " + ex.Message);
                }
            }
        }

        private void OnHomeSceneLoaded()
        {
            CompositePartFactory.EnsurePartsRegistered();
        }

        private void OnBuildSceneLoaded()
        {
            CompositePartFactory.RefreshBuildPickGrid();
            EnsureBuildHotkeyWatcher();
        }

        private void OnWorldSceneLoaded()
        {
            CompositePartFactory.EnsurePartsRegistered();
            EnsureCrewedRightClickWatcher();
        }

        private static void EnsureCrewedRightClickWatcher()
        {
            if (UnityEngine.Object.FindObjectOfType<CrewedCompositeRightClickWatcher>() != null) return;
            GameObject go = new GameObject("CompositeParts_CrewedRightClickWatcher");
            go.AddComponent<CrewedCompositeRightClickWatcher>();
        }

        private static void EnsureBuildHotkeyWatcher()
        {
            if (SFS.Builds.BuildManager.main == null) return;
            if (SFS.Builds.BuildManager.main.GetComponent<BuildOverlapHotkeyWatcher>() == null)
            {
                SFS.Builds.BuildManager.main.gameObject.AddComponent<BuildOverlapHotkeyWatcher>();
            }
        }
    }

    internal class BuildOverlapHotkeyWatcher : MonoBehaviour
    {
        private static System.Reflection.MethodInfo _getKeyDownMethod;
        private static bool _lookupAttempted;

        private void Update()
        {
            if (Settings.HasNativeBuildKeyHook) return;

            if (!_lookupAttempted)
            {
                _lookupAttempted = true;
                Type inputType = AccessTools.TypeByName("UnityEngine.Input");
                if (inputType != null)
                {
                    _getKeyDownMethod = AccessTools.Method(inputType, "GetKeyDown", new Type[] { typeof(KeyCode) });
                }
            }

            if (_getKeyDownMethod == null) return;

            object pressed = _getKeyDownMethod.Invoke(null, new object[] { Settings.GetToggleOverlapKeyCode() });
            if (pressed is bool b && b)
            {
                Settings.ToggleOverlapFromBuild();
            }
        }
    }

    internal class CrewedCompositeRightClickWatcher : MonoBehaviour
    {
        private static System.Reflection.MethodInfo _getMouseDownMethod;
        private static System.Reflection.PropertyInfo _mousePosProp;
        private static bool _lookupAttempted;

        private void Update()
        {
            if (SFS.Builds.BuildManager.main != null) return;
            if (!_lookupAttempted)
            {
                _lookupAttempted = true;
                Type inputType = AccessTools.TypeByName("UnityEngine.Input");
                if (inputType != null)
                {
                    _getMouseDownMethod = AccessTools.Method(inputType, "GetMouseButtonDown", new Type[] { typeof(int) });
                    _mousePosProp = inputType.GetProperty("mousePosition", System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Static);
                }
            }
            if (_getMouseDownMethod == null || _mousePosProp == null) return;

            bool rightDown = false;
            try { rightDown = (bool)_getMouseDownMethod.Invoke(null, new object[] { 1 }); }
            catch { return; }
            if (!rightDown) return;

            try
            {
                if (UnityEngine.EventSystems.EventSystem.current != null &&
                    UnityEngine.EventSystems.EventSystem.current.IsPointerOverGameObject())
                {
                    return;
                }
            }
            catch { }

            Camera cam = Camera.main;
            if (cam == null) return;

            Vector3 screenPos;
            try { screenPos = (Vector3)_mousePosProp.GetValue(null, null); }
            catch { return; }

            Vector3 world3 = cam.ScreenToWorldPoint(new Vector3(screenPos.x, screenPos.y, Math.Abs(cam.transform.position.z)));
            Vector2 world2 = new Vector2(world3.x, world3.y);

            SFS.World.CrewModule hitCrew = FindCrewedCompositeAt(world2);
            if (hitCrew != null)
            {
                CompositeParts.Patches.CrewedCompositeMenuGuard.AllowMenuOpen = true;
                try
                {
                    hitCrew.OpenPartMenu(canBoardWorld: true);
                }
                finally
                {
                    CompositeParts.Patches.CrewedCompositeMenuGuard.AllowMenuOpen = false;
                }
            }
        }

        private static SFS.World.CrewModule FindCrewedCompositeAt(Vector2 worldPos)
        {
            try
            {
                Collider2D[] hits = Physics2D.OverlapPointAll(worldPos);
                if (hits != null)
                {
                    for (int i = 0; i < hits.Length; i++)
                    {
                        if (hits[i] == null) continue;
                        CompositePartController ctrl = hits[i].GetComponentInParent<CompositePartController>();
                        if (ctrl == null) continue;
                        SFS.World.CrewModule crew = ctrl.GetComponent<SFS.World.CrewModule>();
                        if (crew != null) return crew;
                    }
                }
            }
            catch { }

            try
            {
                SFS.World.Rocket active = SFS.World.PlayerController.main != null
                    ? SFS.World.PlayerController.main.player.Value as SFS.World.Rocket
                    : null;
                SFS.World.CrewModule fromActive = CheckRocket(active, worldPos);
                if (fromActive != null) return fromActive;
            }
            catch { }
            return null;
        }

        private static SFS.World.CrewModule CheckRocket(SFS.World.Rocket rocket, Vector2 worldPos)
        {
            if (rocket == null || rocket.partHolder == null || rocket.partHolder.parts == null) return null;
            for (int i = 0; i < rocket.partHolder.parts.Count; i++)
            {
                SFS.Parts.Part p = rocket.partHolder.parts[i];
                if (p == null) continue;
                CompositePartController ctrl = p.GetComponent<CompositePartController>();
                if (ctrl == null || ctrl.Definition == null) continue;
                SFS.World.CrewModule crew = p.GetComponent<SFS.World.CrewModule>();
                if (crew == null) continue;
                Vector3 local3 = p.transform.InverseTransformPoint(new Vector3(worldPos.x, worldPos.y, p.transform.position.z));
                Rect r = ctrl.Definition.LocalBounds;
                if (r.width > 0f && r.height > 0f && r.Contains(new Vector2(local3.x, local3.y)))
                {
                    return crew;
                }
            }
            return null;
        }
    }
}
