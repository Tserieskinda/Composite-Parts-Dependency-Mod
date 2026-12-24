using System;
using System.Collections.Generic;
using System.IO;
using CompositeParts.Core;
using SFS.Parts;
using SFS.Parts.Modules;
using SFS.World;
using UnityEngine;

namespace CompositeParts.API
{
    /// <summary>
    /// Public static API consumed by dependent SFS mods.
    /// Allows any mod to turn a BP-edited blueprint into a single reusable custom part
    /// and subscribe to activation/use events with full rocket context.
    /// </summary>
    public static class CompositePartsAPI
    {
        public const string RuntimePrefix = "cp_";

        private static readonly Dictionary<string, CompositePartDefinition> _definitions =
            new Dictionary<string, CompositePartDefinition>(StringComparer.OrdinalIgnoreCase);

        private static readonly Dictionary<string, CompositePartDefinition> _byRuntimeName =
            new Dictionary<string, CompositePartDefinition>(StringComparer.OrdinalIgnoreCase);

        private static readonly Dictionary<string, List<Action<CompositePartContext>>> _activationHandlers =
            new Dictionary<string, List<Action<CompositePartContext>>>(StringComparer.OrdinalIgnoreCase);

        private static readonly List<Action<CompositePartContext>> _globalActivationHandlers =
            new List<Action<CompositePartContext>>();

        public static int Count => _definitions.Count;

        public static string ToRuntimePartName(string partId)
        {
            if (string.IsNullOrWhiteSpace(partId))
            {
                throw new ArgumentException("partId cannot be empty.", nameof(partId));
            }

            return partId.StartsWith(RuntimePrefix, StringComparison.OrdinalIgnoreCase)
                ? partId
                : RuntimePrefix + partId;
        }

        public static CompositePartDefinition RegisterFromBlueprintFile(
            string modId,
            string partId,
            string blueprintPath,
            CompositePartOptions options = null)
        {
            if (string.IsNullOrEmpty(blueprintPath) || !File.Exists(blueprintPath))
            {
                throw new FileNotFoundException("Blueprint file not found for composite part registration.", blueprintPath);
            }

            string json = File.ReadAllText(blueprintPath);
            return RegisterFromBlueprintJson(modId, partId, json, options);
        }

        public static CompositePartDefinition RegisterFromBlueprintJson(
            string modId,
            string partId,
            string blueprintJson,
            CompositePartOptions options = null)
        {
            CompositePartOptions opts = options ?? new CompositePartOptions();
            CompositePartDefinition def = BlueprintCompiler.Compile(modId, partId, blueprintJson, opts);

            if (opts.RequireSingleConnectedComponent && !def.IsSingleConnectedAssembly)
            {
                throw new InvalidOperationException(
                    "Blueprint for '" + partId + "' has " + def.ConnectedComponentCount +
                    " disconnected part islands. Connect all parts or set RequireSingleConnectedComponent = false.");
            }

            RegisterDefinition(def);
            return def;
        }

        public static void RegisterDefinition(CompositePartDefinition definition)
        {
            if (definition == null) throw new ArgumentNullException(nameof(definition));
            if (string.IsNullOrWhiteSpace(definition.PartId))
            {
                throw new ArgumentException("CompositePartDefinition.PartId is required.");
            }

            definition.RuntimePartName = ToRuntimePartName(definition.PartId);
            _definitions[definition.PartId] = definition;
            _byRuntimeName[definition.RuntimePartName] = definition;

            CompositePartFactory.TryRegisterSingle(definition);
            Debug.Log("[CompositeParts] Registered composite part '" + definition.PartId + "' (" +
                      definition.SubParts.Count + " sub-parts -> 1 part) from mod '" + definition.OwnerModId + "'.");
        }

        public static bool TryGetDefinition(string partIdOrRuntimeName, out CompositePartDefinition definition)
        {
            if (string.IsNullOrEmpty(partIdOrRuntimeName))
            {
                definition = null;
                return false;
            }

            if (_definitions.TryGetValue(partIdOrRuntimeName, out definition) ||
                _byRuntimeName.TryGetValue(partIdOrRuntimeName, out definition))
            {
                return true;
            }

            const string cloneSuffix = "(Clone)";
            if (partIdOrRuntimeName.EndsWith(cloneSuffix, StringComparison.Ordinal))
            {
                string trimmed = partIdOrRuntimeName.Substring(0, partIdOrRuntimeName.Length - cloneSuffix.Length).Trim();
                if (_definitions.TryGetValue(trimmed, out definition) ||
                    _byRuntimeName.TryGetValue(trimmed, out definition))
                {
                    return true;
                }
            }

            return false;
        }

        public static bool TryGetDefinition(Part part, out CompositePartDefinition definition)
        {
            if (part == null)
            {
                definition = null;
                return false;
            }

            CompositePartController controller = part.GetComponent<CompositePartController>();
            if (controller != null && controller.Definition != null)
            {
                definition = controller.Definition;
                return true;
            }

            return TryGetDefinition(part.name, out definition);
        }

        public static IReadOnlyCollection<CompositePartDefinition> GetAllDefinitions()
        {
            return _definitions.Values;
        }

        public static bool IsCompositePart(Part part)
        {
            if (part == null) return false;
            CompositePartDefinition def;
            return part.GetComponent<CompositePartController>() != null ||
                   TryGetDefinition(part, out def);
        }

        public static CompositePartController GetCompositeController(Part part)
        {
            return part == null ? null : part.GetComponent<CompositePartController>();
        }

        public static bool TryGetController(Part part, out CompositePartController controller)
        {
            controller = GetCompositeController(part);
            return controller != null;
        }

        public static void ConfigureOverlapBehavior(
            bool allowOverlapWithoutClippingCheat,
            CompositeOverlapScope scope = CompositeOverlapScope.CompositePartsOnly,
            bool connectSurfacesOnOverlap = true)
        {
            CompositePartsSettingsData cfg = CompositePartsSettings.Current;
            cfg.AllowOverlapWithoutClippingCheat = allowOverlapWithoutClippingCheat;
            cfg.OverlapScope = scope;
            cfg.ConnectSurfacesOnOverlap = connectSurfacesOnOverlap;
            CompositePartsSettings.Save();
            CompositeParts.Patches.OverlapClipPatches.RefreshBuildGridVisuals();
        }

        public static bool ShouldAllowOverlapWithoutCheat(Part partA, Part partB)
        {
            CompositePartsSettingsData cfg = CompositePartsSettings.Current;
            if (!cfg.AllowOverlapWithoutClippingCheat) return false;
            if (cfg.OverlapScope == CompositeOverlapScope.AllParts) return true;

            CompositePartDefinition defA = null;
            CompositePartDefinition defB = null;
            bool hasA = partA != null && TryGetDefinition(partA, out defA);
            bool hasB = partB != null && TryGetDefinition(partB, out defB);

            return (hasA && defA != null && defA.AllowOverlapWithoutClippingCheat) ||
                   (hasB && defB != null && defB.AllowOverlapWithoutClippingCheat);
        }

        public static bool ShouldConnectSurfacesOnOverlap(Part partA, Part partB)
        {
            CompositePartsSettingsData cfg = CompositePartsSettings.Current;
            if (!cfg.AllowOverlapWithoutClippingCheat || !cfg.ConnectSurfacesOnOverlap) return false;
            if (cfg.OverlapScope == CompositeOverlapScope.AllParts) return true;

            CompositePartDefinition defA = null;
            CompositePartDefinition defB = null;
            bool hasA = partA != null && TryGetDefinition(partA, out defA);
            bool hasB = partB != null && TryGetDefinition(partB, out defB);

            return (hasA && defA != null && defA.ConnectSurfacesOnOverlap) ||
                   (hasB && defB != null && defB.ConnectSurfacesOnOverlap);
        }

        public static void SubscribeActivation(string partId, Action<CompositePartContext> handler)
        {
            if (string.IsNullOrEmpty(partId) || handler == null) return;

            List<Action<CompositePartContext>> list;
            if (!_activationHandlers.TryGetValue(partId, out list))
            {
                list = new List<Action<CompositePartContext>>();
                _activationHandlers[partId] = list;
            }

            if (!list.Contains(handler))
            {
                list.Add(handler);
            }
        }

        public static void SubscribeAllActivations(Action<CompositePartContext> handler)
        {
            if (handler != null && !_globalActivationHandlers.Contains(handler))
            {
                _globalActivationHandlers.Add(handler);
            }
        }

        public static void UnsubscribeActivation(string partId, Action<CompositePartContext> handler)
        {
            List<Action<CompositePartContext>> list;
            if (!string.IsNullOrEmpty(partId) && _activationHandlers.TryGetValue(partId, out list))
            {
                list.Remove(handler);
            }
        }

        public static void EmitCustomAction(
            Part rootPart,
            string actionId = "activate",
            UsePartData useData = null,
            PolygonData hitPolygon = null,
            bool fromStaging = false)
        {
            if (rootPart == null) return;

            CompositePartController controller = rootPart.GetComponent<CompositePartController>();
            if (controller == null || controller.Definition == null) return;

            CompositePartContext context = new CompositePartContext
            {
                Definition = controller.Definition,
                RootPart = rootPart,
                Rocket = rootPart.GetComponentInParent<Rocket>(),
                UseData = useData,
                HitPolygon = hitPolygon,
                FromStaging = fromStaging,
                ActionId = string.IsNullOrEmpty(actionId) ? "activate" : actionId,
                Timestamp = Time.timeAsDouble
            };

            List<Action<CompositePartContext>> handlers;
            if (_activationHandlers.TryGetValue(controller.Definition.PartId, out handlers))
            {
                for (int i = 0; i < handlers.Count; i++)
                {
                    try
                    {
                        handlers[i].Invoke(context);
                    }
                    catch (Exception ex)
                    {
                        Debug.LogError("[CompositeParts] Activation handler error for '" +
                                       controller.Definition.PartId + "': " + ex);
                    }
                }
            }

            for (int i = 0; i < _globalActivationHandlers.Count; i++)
            {
                try
                {
                    _globalActivationHandlers[i].Invoke(context);
                }
                catch (Exception ex)
                {
                    Debug.LogError("[CompositeParts] Global activation handler error: " + ex);
                }
            }
        }
    }
}
