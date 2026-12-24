using CompositeParts.Core;
using CompositeParts.Patches;
using ModLoader;
using SFS.Input;
using SFS.UI;
using UnityEngine;

namespace CompositeParts
{
    public class Settings : ModKeybindings
    {
        public static Settings Main { get; private set; }

        public KeybindingsPC.Key MergeSelectionKey = KeyCode.M;
        public KeybindingsPC.Key InspectCompositeKey = KeyCode.K;
        public KeybindingsPC.Key ToggleOverlapKey = KeyCode.O;

        public static void Setup()
        {
            Main = SetupKeybindings<Settings>(CompositePartsMod.Main);
        }

        public override void CreateUI()
        {
            Settings defaults = new Settings();
            CreateUI_Text("CompositeParts Dependency");
            CreateUI_Keybinding(MergeSelectionKey, defaults.MergeSelectionKey, "Merge Connected Parts (VAB)");
            CreateUI_Keybinding(InspectCompositeKey, defaults.InspectCompositeKey, "Inspect Composite Metadata");
            CreateUI_Keybinding(ToggleOverlapKey, defaults.ToggleOverlapKey, "Toggle Overlap Without Clipping Cheat");

            var addBuildKey = HarmonyLib.AccessTools.Method(typeof(ModKeybindings), "AddOnKeyDown_Build",
                new System.Type[] { typeof(KeybindingsPC.Key), typeof(System.Action) });
            if (addBuildKey != null)
            {
                addBuildKey.Invoke(this, new object[] { ToggleOverlapKey, new System.Action(ToggleOverlapFromBuild) });
                HasNativeBuildKeyHook = true;
            }
        }

        internal static bool HasNativeBuildKeyHook { get; private set; }

        internal static KeyCode GetToggleOverlapKeyCode()
        {
            if (Main == null || Main.ToggleOverlapKey == null) return KeyCode.O;
            var keyField = HarmonyLib.AccessTools.Field(typeof(KeybindingsPC.Key), "key");
            if (keyField != null && keyField.GetValue(Main.ToggleOverlapKey) is KeyCode kc)
            {
                return kc;
            }
            return KeyCode.O;
        }

        public static void ToggleOverlapFromBuild()
        {
            bool enabled = CompositePartsSettings.ToggleAllowOverlapWithoutClippingCheat();
            OverlapClipPatches.RefreshBuildGridVisuals();

            string state = enabled ? "ON (no gray / surface attach enabled)" : "OFF (vanilla clipping check)";
            if (MsgDrawer.main != null)
            {
                MsgDrawer.main.Log("CompositeParts Overlap Without Cheat: " + state);
            }
        }
    }
}
