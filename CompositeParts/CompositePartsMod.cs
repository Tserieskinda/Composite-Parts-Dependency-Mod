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
        public override string ModVersion => "1.0.0";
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
}
