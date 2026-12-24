using System;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;

namespace CompositeParts.Core
{
    public enum CompositeOverlapScope
    {
        AllParts = 0,
        CompositePartsOnly = 1
    }

    [Serializable]
    public class CompositePartsSettingsData
    {
        public int ConfigVersion = 2;
        public bool AllowOverlapWithoutClippingCheat = true;
        public CompositeOverlapScope OverlapScope = CompositeOverlapScope.CompositePartsOnly;
        public bool ConnectSurfacesOnOverlap = true;
        public bool PreservePartClippingCheatFlag = true;
    }

    /// <summary>
    /// Persistent configuration for CompositeParts dependency behavior,
    /// stored as settings.json inside the CompositeParts mod folder.
    /// Defaults to CompositePartsOnly so vanilla parts still obey the Part Clipping cheat.
    /// </summary>
    public static class CompositePartsSettings
    {
        private const int CurrentConfigVersion = 2;
        private static CompositePartsSettingsData _current = new CompositePartsSettingsData();
        private static bool _loaded;

        public static CompositePartsSettingsData Current
        {
            get
            {
                if (!_loaded) Load();
                return _current;
            }
        }

        public static string SettingsFilePath
        {
            get
            {
                string folder = CompositePartsMod.Main != null ? CompositePartsMod.Main.ModFolder : null;
                if (string.IsNullOrEmpty(folder))
                {
                    return null;
                }
                return Path.Combine(folder, "settings.json");
            }
        }

        public static void Load()
        {
            _loaded = true;
            string path = SettingsFilePath;
            if (string.IsNullOrEmpty(path)) return;

            try
            {
                if (!File.Exists(path))
                {
                    Save();
                    return;
                }

                string json = File.ReadAllText(path);
                CompositePartsSettingsData parsed = JsonConvert.DeserializeObject<CompositePartsSettingsData>(json);
                if (parsed != null)
                {
                    if (parsed.ConfigVersion < CurrentConfigVersion)
                    {
                        // Migrate v1 configs that defaulted to AllParts back to safe CompositePartsOnly
                        parsed.OverlapScope = CompositeOverlapScope.CompositePartsOnly;
                        parsed.ConfigVersion = CurrentConfigVersion;
                        _current = parsed;
                        Save();
                    }
                    else
                    {
                        _current = parsed;
                    }
                }
            }
            catch (Exception ex)
            {
                Debug.LogWarning("[CompositeParts] Failed loading settings.json, using defaults: " + ex.Message);
                _current = new CompositePartsSettingsData();
            }
        }

        public static void Save()
        {
            string path = SettingsFilePath;
            if (string.IsNullOrEmpty(path)) return;

            try
            {
                string dir = Path.GetDirectoryName(path);
                if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir))
                {
                    Directory.CreateDirectory(dir);
                }

                string json = JsonConvert.SerializeObject(_current, Formatting.Indented);
                File.WriteAllText(path, json);
            }
            catch (Exception ex)
            {
                Debug.LogWarning("[CompositeParts] Failed saving settings.json: " + ex.Message);
            }
        }

        public static bool ToggleAllowOverlapWithoutClippingCheat()
        {
            Current.AllowOverlapWithoutClippingCheat = !Current.AllowOverlapWithoutClippingCheat;
            Save();
            return Current.AllowOverlapWithoutClippingCheat;
        }
    }
}
