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
            _harmony.PatchAll();
            OverlapClipPatches.Apply(_harmony);

            SceneHelper.OnBuildSceneLoaded += OnBuildSceneLoaded;
            SceneHelper.OnWorldSceneLoaded += OnWorldSceneLoaded;
            SceneHelper.OnHomeSceneLoaded += OnHomeSceneLoaded;

            Debug.Log("[CompositeParts] Early_Load initialized and Harmony patches applied.");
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
        private void Update()
        {
            if (Settings.HasNativeBuildKeyHook) return;
            if (Input.GetKeyDown(Settings.GetToggleOverlapKeyCode()))
            {
                Settings.ToggleOverlapFromBuild();
            }
        }
    }
}
