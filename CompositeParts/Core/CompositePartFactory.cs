using System;
using System.Collections.Generic;
using System.Globalization;
using CompositeParts.API;
using HarmonyLib;
using SFS;
using SFS.Builds;
using SFS.Parts;
using SFS.Parts.Modules;
using SFS.Translations;
using SFS.Variables;
using SFS.World;
using UnityEngine;

namespace CompositeParts.Core
{
    /// <summary>
    /// Dynamically builds synthetic Part prefabs from compiled CompositePartDefinitions,
    /// registers both Base.partsLoader.parts and Base.partsLoader.partVariants (VariantRef)
    /// using verified SFS 1.7 Part, VariablesModule, Composed_Float, and PickCategory APIs.
    /// </summary>
    public static class CompositePartFactory
    {
        private static readonly HashSet<string> _registeredRuntimeNames =
            new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        private static readonly Dictionary<string, PickCategory> _customCategories =
            new Dictionary<string, PickCategory>(StringComparer.OrdinalIgnoreCase);

        private static Transform _prefabHolder;

        private static Transform GetPrefabHolder()
        {
            if (_prefabHolder == null)
            {
                GameObject holder = new GameObject("CompositeParts_PrefabRegistry");
                UnityEngine.Object.DontDestroyOnLoad(holder);
                holder.SetActive(false);
                _prefabHolder = holder.transform;
            }
            return _prefabHolder;
        }

        public static void EnsurePartsRegistered()
        {
            if (Base.partsLoader == null || Base.partsLoader.parts == null || Base.partsLoader.partVariants == null)
            {
                return;
            }

            foreach (CompositePartDefinition def in CompositePartsAPI.GetAllDefinitions())
            {
                TryRegisterSingle(def);
            }
        }

        public static void TryRegisterSingle(CompositePartDefinition def)
        {
            if (def == null || Base.partsLoader == null || Base.partsLoader.parts == null || Base.partsLoader.partVariants == null)
            {
                return;
            }

            Part existingPart;
            if (Base.partsLoader.parts.TryGetValue(def.RuntimePartName, out existingPart) && existingPart != null)
            {
                EnsureVariantRegistered(existingPart);
                return;
            }

            GameObject rootObj = new GameObject(def.RuntimePartName);
            rootObj.transform.SetParent(GetPrefabHolder(), false);

            VariablesModule rootVariables = rootObj.AddComponent<VariablesModule>();
            OrientationModule rootOrientation = rootObj.AddComponent<OrientationModule>();
            rootOrientation.orientation = new Orientation_Local
            {
                Value = new Orientation(1f, 1f, 0f)
            };

            Part syntheticPrefab = rootObj.AddComponent<Part>();
            syntheticPrefab.name = def.RuntimePartName;
            syntheticPrefab.displayName = CreatePlainTextVariable(def.DisplayName);
            syntheticPrefab.pickCategoryName = CreatePlainTextVariable(def.Category);
            syntheticPrefab.description = CreatePlainTextVariable(def.Description);
            syntheticPrefab.variablesModule = rootVariables;
            syntheticPrefab.orientation = rootOrientation;
            syntheticPrefab.density = new Float_Local { Value = 0.5f };
            syntheticPrefab.onPartUsed = new UsePartUnityEvent();

            // Configure aggregate mass & center of mass via Composed_Float / Composed_Vector2
            Composed_Float mass = new Composed_Float(def.TotalMass.ToString("0.###", CultureInfo.InvariantCulture));
            AccessTools.Field(typeof(Composed<float>), "variables")?.SetValue(mass, rootVariables);
            syntheticPrefab.mass = mass;

            Composed_Vector2 com = new Composed_Vector2(def.CenterOfMassOffset);
            AccessTools.Field(typeof(Composed<float>), "variables")?.SetValue(com.x, rootVariables);
            AccessTools.Field(typeof(Composed<float>), "variables")?.SetValue(com.y, rootVariables);
            AccessTools.Field(typeof(Composed<Vector2>), "variables")?.SetValue(com, rootVariables);
            syntheticPrefab.centerOfMass = com;

            // Configure Variant + PickTag so PickGridUI displays the composite part
            PickCategory pickCategory = ResolveOrCreatePickCategory(def.Category);
            Variants.PickTag pickTag = new Variants.PickTag
            {
                tag = pickCategory,
                priority = 0
            };

            syntheticPrefab.variants = new Variants[]
            {
                new Variants
                {
                    tags = new Variants.PickTag[] { pickTag },
                    variants = new Variants.Variant[]
                    {
                        new Variants.Variant
                        {
                            tags = new Variants.PickTag[] { pickTag },
                            changes = Array.Empty<Variants.Variable>(),
                            cost = 0
                        }
                    }
                }
            };

            // Instantiate each sub-part inside the composite prefab hierarchy
            for (int i = 0; i < def.SubParts.Count; i++)
            {
                CompositeSubPart sub = def.SubParts[i];
                Part subSource;
                if (!Base.partsLoader.parts.TryGetValue(sub.PartName, out subSource) || subSource == null)
                {
                    Debug.LogWarning("[CompositeParts] Sub-part '" + sub.PartName + "' missing in PartsLoader for '" + def.PartId + "'.");
                    continue;
                }

                Part subInstance = UnityEngine.Object.Instantiate(subSource, syntheticPrefab.transform);
                subInstance.name = def.RuntimePartName + "_sub_" + i;
                subInstance.transform.localPosition = new Vector3(sub.LocalPosition.x, sub.LocalPosition.y, 0f);

                CompositeSubPartState subState = subInstance.gameObject.AddComponent<CompositeSubPartState>();
                subState.PopulateFrom(sub);

                // Prevent welded sub-parts from auto-adapting width_a/width_b to adjacent sub-parts
                CompositePartController.DisableAdaptModules(subInstance.gameObject, destroyImmediate: true);

                // Apply BP variables (with save=true) and orientation BEFORE initializing meshes/skins
                CompositePartController.ApplyVariablesToSubPart(subInstance.gameObject, subState);
                CompositePartController.ApplyOrientationToSubPart(subInstance.gameObject, sub.Orientation);

                // Bake sub-part visuals/meshes/skins/burns while subInstance is still a complete Part
                try
                {
                    var initMethod = AccessTools.Method(typeof(Part), "Initialize_Part", Type.EmptyTypes)
                        ?? AccessTools.Method(typeof(Part), "Initialize", Type.EmptyTypes);
                    initMethod?.Invoke(subInstance, null);
                }
                catch (Exception ex)
                {
                    Debug.LogWarning("[CompositeParts] Initialize_Part warning on sub-part '" + sub.PartName + "': " + ex.Message);
                }

                CompositePartController.RefreshSubPartSkinsAndMeshes(subInstance.gameObject);
                if (subState.HasBurn)
                {
                    CompositePartController.ApplyBurnDataToSubPart(subInstance.gameObject, subState, null);
                }

                // Preserve child onPartUsed UnityEvent before stripping duplicate Part component
                if (subInstance.onPartUsed != null && subInstance.onPartUsed.GetPersistentEventCount() > 0)
                {
                    CompositeSubPartRelay relay = subInstance.gameObject.AddComponent<CompositeSubPartRelay>();
                    relay.SubPartIndex = i;
                    relay.SubPartName = sub.PartName;
                    relay.ForwardedOnPartUsed = subInstance.onPartUsed;
                }

                // Re-target MovingMassModule references to the composite root Part
                MovingMassModule[] movingMassModules = subInstance.GetComponentsInChildren<MovingMassModule>(true);
                for (int m = 0; m < movingMassModules.Length; m++)
                {
                    if (movingMassModules[m] != null)
                    {
                        movingMassModules[m].part = syntheticPrefab;
                    }
                }

                // Strip DLC ownership checks from welded sub-parts so Career/Unlocked state is controlled by composite root
                OwnModule[] ownModules = subInstance.GetComponentsInChildren<OwnModule>(true);
                for (int o = 0; o < ownModules.Length; o++)
                {
                    if (ownModules[o] != null)
                    {
                        UnityEngine.Object.DestroyImmediate(ownModules[o]);
                    }
                }

                // Destroy only the child Part component so ColliderModule/ResourceModule/HeatModule walk up to root Part
                UnityEngine.Object.DestroyImmediate(subInstance);
            }

            // Strip blocked gameplay modules from welded sub-parts on the prefab
            CompositeFeatureFilter.ApplyFeatureBlocking(rootObj, def.CosmeticOnly, def.BlockedModules);
            if (def.PropertyOverrides != null)
            {
                CompositeFeatureFilter.ApplyPropertyOverrides(syntheticPrefab, rootObj, def.PropertyOverrides);
            }

            // Attach vanilla SFS CrewModule (used directly by AstronautMod) with NO ControlModule
            // so crewed composite parts hold astronauts without acting as a capsule/probe.
            if (def.CrewCapacity > 0)
            {
                AttachCrewModuleIfNeeded(rootObj, rootVariables, def);
            }

            CompositePartController controller = rootObj.AddComponent<CompositePartController>();
            controller.Initialize(def, syntheticPrefab);
            ResetPartModuleCache(syntheticPrefab);

            Base.partsLoader.parts[def.RuntimePartName] = syntheticPrefab;
            EnsureVariantRegistered(syntheticPrefab);
            _registeredRuntimeNames.Add(def.RuntimePartName);
        }

        public static void RefreshBuildPickGrid()
        {
            EnsurePartsRegistered();

            if (BuildManager.main == null || BuildManager.main.pickGrid == null)
            {
                return;
            }

            try
            {
                AccessTools.Method(typeof(PickGridUI), "Initialize")?.Invoke(BuildManager.main.pickGrid, null);
                Debug.Log("[CompositeParts] PickGridUI refreshed with " + _registeredRuntimeNames.Count + " composite parts.");
            }
            catch (Exception ex)
            {
                Debug.LogWarning("[CompositeParts] Failed refreshing PickGridUI: " + ex.Message);
            }
        }

        private static void EnsureVariantRegistered(Part part)
        {
            if (part == null || Base.partsLoader == null || Base.partsLoader.partVariants == null)
            {
                return;
            }

            for (int i = 0; i < part.variants.Length; i++)
            {
                for (int j = 0; j < part.variants[i].variants.Length; j++)
                {
                    VariantRef variantRef = new VariantRef(part, i, j);
                    Base.partsLoader.partVariants[variantRef.GetNameID()] = variantRef;
                }
            }
        }

        private static PickCategory ResolveOrCreatePickCategory(string categoryName)
        {
            string normalized = string.IsNullOrWhiteSpace(categoryName) ? "Composite" : categoryName.Trim();

            Dictionary<string, PickCategory> stockCategories = ResourcesLoader.GetFiles_Dictionary<PickCategory>("Pick Categories");
            if (stockCategories != null)
            {
                PickCategory exact;
                if (stockCategories.TryGetValue(normalized, out exact) && exact != null)
                {
                    return exact;
                }

                foreach (KeyValuePair<string, PickCategory> kv in stockCategories)
                {
                    if (kv.Value == null) continue;
                    string label = kv.Value.displayName != null ? (string)kv.Value.displayName.Field : string.Empty;
                    if (string.Equals(kv.Key, normalized, StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(label, normalized, StringComparison.OrdinalIgnoreCase))
                    {
                        return kv.Value;
                    }
                }
            }

            PickCategory cached;
            if (_customCategories.TryGetValue(normalized, out cached) && cached != null)
            {
                return cached;
            }

            PickCategory created = ScriptableObject.CreateInstance<PickCategory>();
            created.name = normalized;
            created.hideFlags = HideFlags.HideAndDontSave;
            created.displayName = CreatePlainTextVariable(normalized);
            _customCategories[normalized] = created;
            return created;
        }

        private static TranslationVariable CreatePlainTextVariable(string text)
        {
            string safe = text ?? string.Empty;
            TranslationVariable tv = new TranslationVariable(Field.Text(safe));
            tv.plainText = true;
            AccessTools.Field(typeof(TranslationVariable), "TranslatableName")?.SetValue(tv, safe);
            return tv;
        }

        private static void AttachCrewModuleIfNeeded(GameObject rootObj, VariablesModule rootVariables, CompositePartDefinition def)
        {
            int capacity = Math.Max(1, def.CrewCapacity);
            CrewModule crew = rootObj.AddComponent<CrewModule>();
            crew.baseMass = def.TotalMass;
            crew.hasControl = CreateBoundBoolReference(rootVariables, "crew_has_control", false);
            crew.needsCrewForControl = CreateBoundBoolReference(rootVariables, "crew_needs_control", false);

            CrewModule.Seat[] seats = new CrewModule.Seat[capacity];
            for (int s = 0; s < capacity; s++)
            {
                seats[s] = new CrewModule.Seat
                {
                    astronaut = CreateBoundStringReference(rootVariables, "crew_" + s + "_astronaut", string.Empty),
                    hatchPosition = def.CrewHatchOffset,
                    externalSeat = false,
                    astronautModel = null,
                    resources = null
                };
            }
            crew.seats = seats;
        }

        private static Bool_Reference CreateBoundBoolReference(VariablesModule vars, string varName, bool initialValue)
        {
            vars.boolVariables.SetValue(varName, initialValue, (true, true));
            Bool_Reference reference = new Bool_Reference();
            reference.referenceToVariables = vars;
            reference.localValue = initialValue;
            AccessTools.Field(typeof(ReferenceVariable<bool>), "variableName")?.SetValue(reference, varName);
            return reference;
        }

        private static String_Reference CreateBoundStringReference(VariablesModule vars, string varName, string initialValue)
        {
            string safe = initialValue ?? string.Empty;
            vars.stringVariables.SetValue(varName, safe, (true, true));
            String_Reference reference = new String_Reference();
            reference.referenceToVariables = vars;
            reference.localValue = safe;
            AccessTools.Field(typeof(ReferenceVariable<string>), "variableName")?.SetValue(reference, varName);
            return reference;
        }

        private static void ResetPartModuleCache(Part part)
        {
            if (part == null) return;

            var modulesDict = AccessTools.Field(typeof(Part), "modules")?.GetValue(part) as Dictionary<string, object>;
            if (modulesDict != null) modulesDict.Clear();

            var moduleCountDict = AccessTools.Field(typeof(Part), "moduleCount")?.GetValue(part) as Dictionary<string, int>;
            if (moduleCountDict != null) moduleCountDict.Clear();
        }
    }
}
