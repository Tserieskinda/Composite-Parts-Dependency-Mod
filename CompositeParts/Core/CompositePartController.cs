using System;
using System.Collections;
using System.Collections.Generic;
using System.Reflection;
using CompositeParts.API;
using HarmonyLib;
using SFS.Parts;
using SFS.Parts.Modules;
using SFS.Variables;
using UnityEngine;

namespace CompositeParts.Core
{
    /// <summary>
    /// Preserves a sub-part's original onPartUsed UnityEvent on its child Transform
    /// after stripping the duplicate Part component so Rocket/Joints treat the assembly as 1 part.
    /// </summary>
    public class CompositeSubPartRelay : MonoBehaviour
    {
        public int SubPartIndex;
        public string SubPartName;
        public UsePartUnityEvent ForwardedOnPartUsed;
    }

    /// <summary>
    /// Unity-serialized snapshot of a welded sub-part's orientation, BP variables (N/B/T),
    /// and burnmark parameters so clones created via Object.Instantiate never lose BP edits,
    /// dimensions, colors, textures, or burnmarks.
    /// </summary>
    public class CompositeSubPartState : MonoBehaviour
    {
        [SerializeField] public int SubPartIndex;
        [SerializeField] public string PartName;
        [SerializeField] public Vector3 Orientation = new Vector3(1f, 1f, 0f);

        [SerializeField] public string[] NumberKeys = Array.Empty<string>();
        [SerializeField] public double[] NumberValues = Array.Empty<double>();

        [SerializeField] public string[] BoolKeys = Array.Empty<string>();
        [SerializeField] public bool[] BoolValues = Array.Empty<bool>();

        [SerializeField] public string[] StringKeys = Array.Empty<string>();
        [SerializeField] public string[] StringValues = Array.Empty<string>();

        [SerializeField] public bool HasBurn;
        [SerializeField] public float BurnAngle;
        [SerializeField] public float BurnIntensity;
        [SerializeField] public float BurnX;
        [SerializeField] public string BurnTop = string.Empty;
        [SerializeField] public string BurnBottom = string.Empty;

        public void PopulateFrom(CompositeSubPart sub)
        {
            if (sub == null) return;

            SubPartIndex = sub.Index;
            PartName = sub.PartName ?? string.Empty;
            Orientation = sub.Orientation;

            CopyDict(sub.NumberVariables, out NumberKeys, out NumberValues);
            CopyDict(sub.ToggleVariables, out BoolKeys, out BoolValues);
            CopyDict(sub.TextVariables, out StringKeys, out StringValues);

            if (sub.Burns != null)
            {
                HasBurn = true;
                BurnAngle = sub.Burns.Angle;
                BurnIntensity = sub.Burns.Intensity;
                BurnX = sub.Burns.X;
                BurnTop = sub.Burns.Top ?? string.Empty;
                BurnBottom = sub.Burns.Bottom ?? string.Empty;
            }
            else
            {
                HasBurn = false;
                BurnAngle = 0f;
                BurnIntensity = 0f;
                BurnX = 0f;
                BurnTop = string.Empty;
                BurnBottom = string.Empty;
            }
        }

        private static void CopyDict<T>(Dictionary<string, T> dict, out string[] keys, out T[] values)
        {
            if (dict == null || dict.Count == 0)
            {
                keys = Array.Empty<string>();
                values = Array.Empty<T>();
                return;
            }

            keys = new string[dict.Count];
            values = new T[dict.Count];
            int idx = 0;
            foreach (KeyValuePair<string, T> kv in dict)
            {
                keys[idx] = kv.Key;
                values[idx] = kv.Value;
                idx++;
            }
        }
    }

    /// <summary>
    /// Attached to the root GameObject of every composite Part prefab and spawned instance.
    /// Re-binds Definition across Unity Object.Instantiate clones, restores sub-part variables,
    /// orientation, textures, colors, meshes, and burnmarks, and routes click/staging
    /// activations to CompositePartsAPI subscribers and welded sub-part receivers.
    /// </summary>
    public class CompositePartController : MonoBehaviour
    {
        private const BindingFlags AnyFlags =
            BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static;

        private static Type _burnMarkType;
        private static bool _burnTypeLookedUp;
        private static Type _initializeInterfaceType;
        private static bool _initInterfaceLookedUp;

        [SerializeField, HideInInspector]
        private string _partId;

        [SerializeField, HideInInspector]
        private Part _rootPart;

        private CompositePartDefinition _definition;
        private readonly List<CompositeSubPartRelay> _subPartRelays = new List<CompositeSubPartRelay>();
        private readonly List<CompositeSubPartState> _subPartStates = new List<CompositeSubPartState>();
        private bool _relaysCached;
        private bool _statesCached;
        private CompositeAnimator _animator;
        private bool _animatorInitialized;
        internal int LastUseFrame = -1;

        public CompositePartDefinition Definition
        {
            get
            {
                EnsureInitialized();
                return _definition;
            }
        }

        public Part RootPart
        {
            get
            {
                EnsureInitialized();
                return _rootPart;
            }
        }

        public void Initialize(CompositePartDefinition definition, Part rootPart)
        {
            _definition = definition;
            _partId = definition != null ? definition.PartId : string.Empty;
            _rootPart = rootPart != null ? rootPart : GetComponent<Part>();
            RefreshRelays();
            RefreshStates();
        }

        private void Awake()
        {
            EnsureInitialized();
            EnsureVariablesAndOrientationApplied();
        }

        private void Start()
        {
            EnsureInitialized();
            EnsureVisualsInitialized(refreshMeshesAndSkins: true);
        }

        public void EnsureInitialized()
        {
            if (_rootPart == null)
            {
                _rootPart = GetComponent<Part>();
            }

            if (_definition == null)
            {
                string lookupKey = !string.IsNullOrEmpty(_partId) ? _partId : gameObject.name;
                CompositePartsAPI.TryGetDefinition(lookupKey, out _definition);
                if (_definition != null && string.IsNullOrEmpty(_partId))
                {
                    _partId = _definition.PartId;
                }
            }

            if (!_relaysCached)
            {
                RefreshRelays();
            }

            if (!_statesCached)
            {
                RefreshStates();
            }
        }

        public void RefreshRelays()
        {
            _subPartRelays.Clear();
            CompositeSubPartRelay[] found = GetComponentsInChildren<CompositeSubPartRelay>(true);
            for (int i = 0; i < found.Length; i++)
            {
                if (found[i] != null)
                {
                    _subPartRelays.Add(found[i]);
                }
            }
            _relaysCached = true;
        }

        public void RefreshStates()
        {
            _subPartStates.Clear();
            CompositeSubPartState[] found = GetComponentsInChildren<CompositeSubPartState>(true);
            for (int i = 0; i < found.Length; i++)
            {
                if (found[i] != null)
                {
                    _subPartStates.Add(found[i]);
                }
            }
            _statesCached = true;
        }

        public void EnsureVariablesAndOrientationApplied()
        {
            EnsureInitialized();

            for (int i = 0; i < _subPartStates.Count; i++)
            {
                CompositeSubPartState state = _subPartStates[i];
                if (state == null) continue;

                DisableAdaptModules(state.gameObject, destroyImmediate: false);
                ApplyVariablesToSubPart(state.gameObject, state);
                ApplyOrientationToSubPart(state.gameObject, state.Orientation);
            }
        }

        public void EnsureAnimatorInitialized()
        {
            if (_animatorInitialized) return;
            EnsureInitialized();
            if (_definition == null || _definition.Animations == null || _definition.Animations.Count == 0)
            {
                return;
            }
            if (!gameObject.scene.IsValid())
            {
                return;
            }
            _animator = GetComponent<CompositeAnimator>();
            if (_animator == null)
            {
                _animator = gameObject.AddComponent<CompositeAnimator>();
            }
            _animator.Initialize(_subPartStates.ToArray(), _definition.Animations);
            _animatorInitialized = true;
        }

        public void EnsureVisualsInitialized(bool refreshMeshesAndSkins)
        {
            EnsureVariablesAndOrientationApplied();
            EnsureAnimatorInitialized();

            if (!refreshMeshesAndSkins) return;

            for (int i = 0; i < _subPartStates.Count; i++)
            {
                CompositeSubPartState state = _subPartStates[i];
                if (state == null) continue;

                RefreshSubPartSkinsAndMeshes(state.gameObject);
            }

            for (int i = 0; i < _subPartStates.Count; i++)
            {
                CompositeSubPartState state = _subPartStates[i];
                if (state == null || !state.HasBurn) continue;

                ApplyBurnDataToSubPart(state.gameObject, state, transform);
            }

            if (_rootPart != null)
            {
                CompositeParts.Patches.OverlapClipPatches.TagCompositePartPolygons(_rootPart);
            }
        }

        public static void ApplyVariablesToSubPart(GameObject subObj, CompositeSubPartState state)
        {
            if (subObj == null || state == null) return;

            VariablesModule vars = subObj.GetComponent<VariablesModule>();
            if (vars == null) return;

            ValueTuple<bool, bool> addAndSave = new ValueTuple<bool, bool>(true, true);

            if (state.NumberKeys != null && state.NumberValues != null)
            {
                int count = Math.Min(state.NumberKeys.Length, state.NumberValues.Length);
                for (int i = 0; i < count; i++)
                {
                    vars.doubleVariables.SetValue(state.NumberKeys[i], state.NumberValues[i], addAndSave);
                }
                SyncVariableListSaves(vars.doubleVariables);
            }

            if (state.BoolKeys != null && state.BoolValues != null)
            {
                int count = Math.Min(state.BoolKeys.Length, state.BoolValues.Length);
                for (int i = 0; i < count; i++)
                {
                    vars.boolVariables.SetValue(state.BoolKeys[i], state.BoolValues[i], addAndSave);
                }
                SyncVariableListSaves(vars.boolVariables);
            }

            if (state.StringKeys != null && state.StringValues != null)
            {
                int count = Math.Min(state.StringKeys.Length, state.StringValues.Length);
                for (int i = 0; i < count; i++)
                {
                    vars.stringVariables.SetValue(state.StringKeys[i], state.StringValues[i], addAndSave);
                }
                SyncVariableListSaves(vars.stringVariables);
            }
        }

        public static void ApplyOrientationToSubPart(GameObject subObj, Vector3 orientation)
        {
            if (subObj == null) return;

            OrientationModule om = subObj.GetComponent<OrientationModule>();
            if (om != null && !ReferenceEquals(om.orientation, null))
            {
                om.orientation.Value = new Orientation(orientation.x, orientation.y, orientation.z);
                om.ApplyOrientation();
            }

            subObj.transform.localEulerAngles = new Vector3(0f, 0f, orientation.z);
            subObj.transform.localScale = new Vector3(orientation.x, orientation.y, 1f);
        }

        public static void DisableAdaptModules(GameObject subObj, bool destroyImmediate)
        {
            if (subObj == null) return;

            MonoBehaviour[] components = subObj.GetComponentsInChildren<MonoBehaviour>(true);
            for (int i = 0; i < components.Length; i++)
            {
                MonoBehaviour mb = components[i];
                if (mb == null) continue;

                string typeName = mb.GetType().Name;
                if (string.Equals(typeName, "AdaptModule", StringComparison.Ordinal) ||
                    string.Equals(typeName, "AdaptTriggerModule", StringComparison.Ordinal))
                {
                    mb.enabled = false;
                    if (destroyImmediate)
                    {
                        UnityEngine.Object.DestroyImmediate(mb);
                    }
                }
            }
        }

        public static void RefreshSubPartSkinsAndMeshes(GameObject subObj)
        {
            if (subObj == null) return;

            MonoBehaviour[] components = subObj.GetComponentsInChildren<MonoBehaviour>(true);

            // 1. Re-evaluate MathModules first so derived mesh/color variables update
            for (int i = 0; i < components.Length; i++)
            {
                MonoBehaviour mb = components[i];
                if (mb == null) continue;
                string typeName = mb.GetType().Name;
                if (typeName.IndexOf("MathModule", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    TryInvokeOptional(mb, "RegisterAll");
                    TryInvokeOptional(mb, "Initialize");
                }
            }

            // 2. Refresh SkinModule & any SFS 1.7 Color / Tint modules
            Type initInterface = GetInitializeInterfaceType();
            for (int i = 0; i < components.Length; i++)
            {
                MonoBehaviour mb = components[i];
                if (mb == null) continue;

                Type t = mb.GetType();
                string typeName = t.Name;
                string ns = t.Namespace ?? string.Empty;
                if (ns.StartsWith("UnityEngine", StringComparison.Ordinal)) continue;

                bool isSkin = string.Equals(typeName, "SkinModule", StringComparison.Ordinal) ||
                              typeName.IndexOf("SkinModule", StringComparison.OrdinalIgnoreCase) >= 0;
                bool isColor = typeName.IndexOf("Color", StringComparison.OrdinalIgnoreCase) >= 0 ||
                               typeName.IndexOf("Tint", StringComparison.OrdinalIgnoreCase) >= 0 ||
                               typeName.IndexOf("Paint", StringComparison.OrdinalIgnoreCase) >= 0;

                if (!isSkin && !isColor) continue;

                if (initInterface != null && initInterface.IsAssignableFrom(t))
                {
                    TryInvokeInterfaceInitialize(mb, initInterface);
                }
                else
                {
                    TryInvokeOptional(mb, "Initialize");
                }

                if (isSkin)
                {
                    TryInvokeOptionalInt(mb, "SetTexture", 0);
                    TryInvokeOptionalInt(mb, "SetTexture", 1);
                    TryInvokeOptional(mb, "SetTexture");
                    TryInvokeOptional(mb, "OnColorTextureChange");
                    TryInvokeOptional(mb, "OnShapeTextureChange");
                    TryInvokeOptional(mb, "UpdateTextures");
                    TryInvokeOptional(mb, "Apply");
                }
                else
                {
                    TryInvokeOptional(mb, "Apply");
                    TryInvokeOptional(mb, "UpdateColor");
                    TryInvokeOptional(mb, "SetColor");
                    TryInvokeOptional(mb, "Refresh");
                }
            }

            // 3. Regenerate all procedural meshes (PipeMesh, PolygonMesh, etc.)
            for (int i = 0; i < components.Length; i++)
            {
                MonoBehaviour mb = components[i];
                if (mb == null) continue;
                TryInvokeOptional(mb, "GenerateMesh");
            }
        }

        public static void ApplyBurnDataToSubPart(GameObject subObj, CompositeSubPartState state, Transform compositeRoot)
        {
            if (subObj == null || state == null || !state.HasBurn) return;

            Type burnType = GetBurnMarkType();
            if (burnType == null) return;

            // Preserve MaterialPropertyBlocks on sibling sub-parts in case BurnMark queries parent Part
            List<KeyValuePair<MeshRenderer, MaterialPropertyBlock>> siblingBlocks = null;
            if (compositeRoot != null)
            {
                MeshRenderer[] allRenderers = compositeRoot.GetComponentsInChildren<MeshRenderer>(true);
                siblingBlocks = new List<KeyValuePair<MeshRenderer, MaterialPropertyBlock>>(allRenderers.Length);
                for (int i = 0; i < allRenderers.Length; i++)
                {
                    MeshRenderer mr = allRenderers[i];
                    if (mr == null || mr.transform.IsChildOf(subObj.transform)) continue;

                    MaterialPropertyBlock block = new MaterialPropertyBlock();
                    mr.GetPropertyBlock(block);
                    siblingBlocks.Add(new KeyValuePair<MeshRenderer, MaterialPropertyBlock>(mr, block));
                }
            }

            try
            {
                Component burnMark = subObj.GetComponent(burnType);
                if (burnMark == null)
                {
                    burnMark = subObj.AddComponent(burnType);
                }
                if (burnMark == null) return;

                PopulateBurnMarkFields(burnMark, burnType, state);

                Type initInterface = GetInitializeInterfaceType();
                if (initInterface != null && initInterface.IsAssignableFrom(burnType))
                {
                    TryInvokeInterfaceInitialize(burnMark, initInterface);
                }
                else
                {
                    TryInvokeOptional(burnMark, "Initialize");
                }

                TryInvokeOptional(burnMark, "ApplyEverything");
            }
            catch (Exception ex)
            {
                Debug.LogWarning("[CompositeParts] Failed applying BurnMark to sub-part '" + state.PartName + "': " + ex.Message);
            }
            finally
            {
                if (siblingBlocks != null)
                {
                    for (int i = 0; i < siblingBlocks.Count; i++)
                    {
                        MeshRenderer mr = siblingBlocks[i].Key;
                        if (mr != null)
                        {
                            mr.SetPropertyBlock(siblingBlocks[i].Value);
                        }
                    }
                }
            }
        }

        private static void PopulateBurnMarkFields(Component burnMark, Type burnType, CompositeSubPartState state)
        {
            MemberInfo burnMember = FindMemberIgnoreCase(burnType, "burn");
            if (burnMember == null) return;

            Type burnValueType = burnMember is FieldInfo bf ? bf.FieldType : ((PropertyInfo)burnMember).PropertyType;
            object burnObj = burnMember is FieldInfo bfi ? bfi.GetValue(burnMark) : ((PropertyInfo)burnMember).GetValue(burnMark, null);
            if (burnObj == null)
            {
                burnObj = Activator.CreateInstance(burnValueType);
            }

            SetMemberValue(burnValueType, burnObj, "angle", state.BurnAngle);
            SetMemberValue(burnValueType, burnObj, "intensity", state.BurnIntensity);
            SetMemberValue(burnValueType, burnObj, "x", state.BurnX);
            SetMemberValue(burnValueType, burnObj, "top", state.BurnTop ?? string.Empty);
            SetMemberValue(burnValueType, burnObj, "bottom", state.BurnBottom ?? string.Empty);

            if (burnMember is FieldInfo fieldInfo)
            {
                fieldInfo.SetValue(burnMark, burnObj);
            }
            else if (burnMember is PropertyInfo propInfo && propInfo.CanWrite)
            {
                propInfo.SetValue(burnMark, burnObj, null);
            }
        }

        private static void SyncVariableListSaves(object variableList)
        {
            if (variableList == null) return;

            try
            {
                Type listType = variableList.GetType();
                FieldInfo savesField = AccessTools.Field(listType, "saves");
                if (savesField != null && savesField.GetValue(variableList) is IList savesList)
                {
                    for (int i = 0; i < savesList.Count; i++)
                    {
                        object entry = savesList[i];
                        if (entry == null) continue;
                        FieldInfo saveFlag = AccessTools.Field(entry.GetType(), "save");
                        if (saveFlag != null && saveFlag.FieldType == typeof(bool))
                        {
                            saveFlag.SetValue(entry, true);
                        }
                    }
                }

                MethodInfo saveVars = AccessTools.Method(listType, "SaveVariables");
                if (saveVars != null && saveVars.GetParameters().Length == 0)
                {
                    saveVars.Invoke(variableList, null);
                }

                MethodInfo onBeforeSerialize = AccessTools.Method(listType, "OnBeforeSerialize");
                if (onBeforeSerialize != null && onBeforeSerialize.GetParameters().Length == 0)
                {
                    onBeforeSerialize.Invoke(variableList, null);
                }
            }
            catch
            {
                // Best-effort sync across SFS versions
            }
        }

        private static Type GetBurnMarkType()
        {
            if (!_burnTypeLookedUp)
            {
                _burnTypeLookedUp = true;
                _burnMarkType = AccessTools.TypeByName("SFS.Parts.Modules.BurnMark")
                    ?? AccessTools.TypeByName("BurnMark");
            }
            return _burnMarkType;
        }

        private static Type GetInitializeInterfaceType()
        {
            if (!_initInterfaceLookedUp)
            {
                _initInterfaceLookedUp = true;
                _initializeInterfaceType = AccessTools.TypeByName("SFS.Parts.Modules.I_InitializePartModule")
                    ?? AccessTools.TypeByName("I_InitializePartModule");
            }
            return _initializeInterfaceType;
        }

        private static void TryInvokeInterfaceInitialize(object target, Type initInterface)
        {
            if (target == null || initInterface == null) return;
            try
            {
                MethodInfo m = initInterface.GetMethod("Initialize", AnyFlags, null, Type.EmptyTypes, null);
                if (m != null) m.Invoke(target, null);
            }
            catch
            {
            }
        }

        private static void TryInvokeOptional(object target, string methodName)
        {
            if (target == null || string.IsNullOrEmpty(methodName)) return;
            try
            {
                MethodInfo m = AccessTools.Method(target.GetType(), methodName, Type.EmptyTypes);
                if (m != null) m.Invoke(target, null);
            }
            catch
            {
            }
        }

        private static void TryInvokeOptionalInt(object target, string methodName, int arg)
        {
            if (target == null || string.IsNullOrEmpty(methodName)) return;
            try
            {
                MethodInfo m = AccessTools.Method(target.GetType(), methodName, new Type[] { typeof(int) });
                if (m != null) m.Invoke(target, new object[] { arg });
            }
            catch
            {
            }
        }

        private static MemberInfo FindMemberIgnoreCase(Type t, string name)
        {
            if (t == null) return null;
            FieldInfo[] fields = t.GetFields(AnyFlags);
            for (int i = 0; i < fields.Length; i++)
            {
                if (string.Equals(fields[i].Name, name, StringComparison.OrdinalIgnoreCase))
                    return fields[i];
            }
            PropertyInfo[] props = t.GetProperties(AnyFlags);
            for (int i = 0; i < props.Length; i++)
            {
                if (string.Equals(props[i].Name, name, StringComparison.OrdinalIgnoreCase))
                    return props[i];
            }
            return null;
        }

        private static void SetMemberValue(Type targetType, object instance, string name, object value)
        {
            MemberInfo member = FindMemberIgnoreCase(targetType, name);
            if (member == null || value == null) return;

            if (member is FieldInfo fi)
            {
                object converted = ConvertValue(value, fi.FieldType);
                fi.SetValue(instance, converted);
            }
            else if (member is PropertyInfo pi && pi.CanWrite)
            {
                object converted = ConvertValue(value, pi.PropertyType);
                pi.SetValue(instance, converted, null);
            }
        }

        private static object ConvertValue(object value, Type targetType)
        {
            if (value == null || targetType.IsInstanceOfType(value)) return value;
            try
            {
                return Convert.ChangeType(value, targetType);
            }
            catch
            {
                return value;
            }
        }

        public void OnCompositeUsed(UsePartData data, PolygonData hitPolygon = null, bool fromStaging = false)
        {
            EnsureInitialized();
            if (_definition == null || _rootPart == null) return;

            EnsureAnimatorInitialized();
            if (_animator != null)
            {
                _animator.Trigger(fromStaging ? CompositeAnimationTrigger.OnStage : CompositeAnimationTrigger.OnUse);
            }

            string actionId = fromStaging ? "stage" : "use";
            CompositePartsAPI.EmitCustomAction(_rootPart, actionId, data, hitPolygon, fromStaging);

            // Invoke any runtime listeners added directly to the root part's UnityEvent
            if (_rootPart.onPartUsed != null && _rootPart.onPartUsed.GetPersistentEventCount() == 0)
            {
                _rootPart.onPartUsed.Invoke(data);
            }

            if (_definition.ForwardSubPartUseEvents)
            {
                for (int i = 0; i < _subPartRelays.Count; i++)
                {
                    CompositeSubPartRelay relay = _subPartRelays[i];
                    if (relay != null && relay.ForwardedOnPartUsed != null)
                    {
                        relay.ForwardedOnPartUsed.Invoke(data);
                    }
                }
            }
        }
    }
}
