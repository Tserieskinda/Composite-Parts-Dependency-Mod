// CompositeParts v1.1.0 runtime feature filtering, property overrides, and animation controller.
using System;
using System.Collections.Generic;
using System.Reflection;
using HarmonyLib;
using SFS.Parts;
using SFS.Parts.Modules;
using SFS.Variables;
using UnityEngine;

namespace CompositeParts.API
{
    public enum CompositeAnimationType
    {
        Extend = 0,
        Grow = 1,
        Rotate = 2,
        Pulse = 3
    }

    public enum CompositeAnimationTrigger
    {
        ManualToggle = 0,
        OnUse = 1,
        OnStage = 2,
        Loop = 3
    }

    public enum CompositeAnimationEasing
    {
        Linear = 0,
        EaseInOut = 1,
        EaseOutCubic = 2,
        EaseOutBack = 3
    }

    [Serializable]
    public class CompositePropertyOverrides
    {
        public Vector2? CenterOfMassOverride;
        public float HeatTolerance = 1200f;
        public float DragMultiplier = 1f;
        public float ImpactTolerance = 14f;
        public float FuelCapacity = 0f;
        public float MaxTorque = 0f;
        public float ElectricCapacity = 0f;

        public CompositePropertyOverrides Clone()
        {
            return new CompositePropertyOverrides
            {
                CenterOfMassOverride = CenterOfMassOverride,
                HeatTolerance = HeatTolerance,
                DragMultiplier = DragMultiplier,
                ImpactTolerance = ImpactTolerance,
                FuelCapacity = FuelCapacity,
                MaxTorque = MaxTorque,
                ElectricCapacity = ElectricCapacity
            };
        }
    }

    [Serializable]
    public class CompositeAnimationSpec
    {
        public string Id;
        public int TargetSubPartIndex = -1; // -1 applies to all welded sub-parts
        public CompositeAnimationType Type = CompositeAnimationType.Extend;
        public CompositeAnimationTrigger Trigger = CompositeAnimationTrigger.OnUse;
        public float DurationSeconds = 1.2f;
        public CompositeAnimationEasing Easing = CompositeAnimationEasing.EaseOutCubic;
        public bool ReverseOnSecondClick = true;
        public bool StartDeployed = false;
        public Vector2 ExtendOffset = Vector2.zero;
        public Vector2 FromScale = Vector2.one;
        public Vector2 ToScale = Vector2.one;
        public float RotateDegrees = 0f;
        public float PulseAmplitude = 0.08f;

        public CompositeAnimationSpec Clone()
        {
            return new CompositeAnimationSpec
            {
                Id = Id,
                TargetSubPartIndex = TargetSubPartIndex,
                Type = Type,
                Trigger = Trigger,
                DurationSeconds = DurationSeconds,
                Easing = Easing,
                ReverseOnSecondClick = ReverseOnSecondClick,
                StartDeployed = StartDeployed,
                ExtendOffset = ExtendOffset,
                FromScale = FromScale,
                ToScale = ToScale,
                RotateDegrees = RotateDegrees,
                PulseAmplitude = PulseAmplitude
            };
        }
    }
}

namespace CompositeParts.Core
{
    using CompositeParts.API;

    /// <summary>
    /// Strips gameplay modules from welded sub-parts so BP-edited children
    /// act purely as visuals/textures unless explicitly allowed, and applies
    /// optional physics/property overrides to the composite root part.
    /// </summary>
    public static class CompositeFeatureFilter
    {
        private const BindingFlags AnyFlags =
            BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance;

        private static readonly HashSet<string> DefaultBlockedTypeNames = new HashSet<string>(StringComparer.Ordinal)
        {
            "ParachuteModule",
            "ResourceModule",
            "EngineModule",
            "SolarPanelModule",
            "DockingPortModule",
            "SeparatorModule",
            "SeparatorBase",
            "DetachModule",
            "SplitModule",
            "BoosterModule",
            "HeatShieldModule",
            "HeatInfoModule",
            "RcsModule",
            "LandingLegModule",
            "ControlModule",
            "TorqueModule",
            "WheelModule",
            "CrewModule",
            "ToggleModule",
            "CoverToggleModule",
            "MoveModule",
            "MultiStepToggleSequenceModule",
            "FlowModule",
            "FuelPipeModule",
            "ActiveModule",
            "ActivationSequenceModule",
            "ActivationZoneModule",
            "LES_Module",
            "VariablesDrawer",
            "MassModule",
            "MovingMassModule",
            "DisableOnNoFlow"
        };

        public static void ApplyFeatureBlocking(GameObject compositeRoot, bool cosmeticOnly, string[] blockedModules)
        {
            if (compositeRoot == null) return;

            HashSet<string> blockSet = new HashSet<string>(StringComparer.Ordinal);
            if (cosmeticOnly)
            {
                foreach (string name in DefaultBlockedTypeNames)
                {
                    blockSet.Add(name);
                }
            }
            if (blockedModules != null)
            {
                foreach (string name in blockedModules)
                {
                    if (!string.IsNullOrEmpty(name))
                    {
                        blockSet.Add(name);
                    }
                }
            }

            if (blockSet.Count == 0) return;

            MonoBehaviour[] behaviours = compositeRoot.GetComponentsInChildren<MonoBehaviour>(true);
            for (int i = 0; i < behaviours.Length; i++)
            {
                MonoBehaviour mb = behaviours[i];
                if (mb == null) continue;
                if (mb.gameObject == compositeRoot && mb is Part) continue;

                if (mb is CompositePartController || mb is CompositeAnimator ||
                    mb is CompositeSubPartState || mb is CompositeSubPartRelay)
                {
                    continue;
                }

                string typeName = mb.GetType().Name;
                bool isMenuModule = cosmeticOnly && mb is I_PartMenu;
                if (isMenuModule || blockSet.Contains(typeName))
                {
                    UnityEngine.Object.DestroyImmediate(mb);
                }
            }
        }

        public static void ApplyPropertyOverrides(
            Part rootPart,
            GameObject compositeRoot,
            CompositePropertyOverrides overrides)
        {
            if (rootPart == null || compositeRoot == null || overrides == null) return;

            try
            {
                if (overrides.CenterOfMassOverride.HasValue && rootPart.variablesModule != null)
                {
                    Composed_Vector2 com = new Composed_Vector2(overrides.CenterOfMassOverride.Value);
                    AccessTools.Field(typeof(Composed<float>), "variables")?.SetValue(com.x, rootPart.variablesModule);
                    AccessTools.Field(typeof(Composed<float>), "variables")?.SetValue(com.y, rootPart.variablesModule);
                    AccessTools.Field(typeof(Composed<Vector2>), "variables")?.SetValue(com, rootPart.variablesModule);
                    rootPart.centerOfMass = com;
                }

                // Best-effort overrides across SFS part modules
                MonoBehaviour[] behaviours = compositeRoot.GetComponentsInChildren<MonoBehaviour>(true);
                for (int i = 0; i < behaviours.Length; i++)
                {
                    MonoBehaviour mb = behaviours[i];
                    if (mb == null) continue;
                    Type type = mb.GetType();
                    string typeName = type.Name;

                    if (overrides.HeatTolerance > 0f &&
                        (typeName.IndexOf("Heat", StringComparison.OrdinalIgnoreCase) >= 0 || typeName == "Part"))
                    {
                        TrySetFloatMember(type, mb, "temperature", overrides.HeatTolerance, onlyIfNamedExact: false, contains: "max");
                    }

                    if (overrides.DragMultiplier > 0f && Math.Abs(overrides.DragMultiplier - 1f) > 0.0001f &&
                        typeName.IndexOf("Drag", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        TryMultiplyFloatMember(type, mb, "dragMultiplier", overrides.DragMultiplier);
                    }

                    if (overrides.ImpactTolerance > 0f && typeName == "Part")
                    {
                        TrySetFloatMember(type, mb, "crashTolerance", overrides.ImpactTolerance, onlyIfNamedExact: true, contains: null);
                    }

                    if (overrides.MaxTorque > 0f && typeName == "TorqueModule")
                    {
                        TrySetFloatMember(type, mb, "torque", overrides.MaxTorque, onlyIfNamedExact: true, contains: null);
                    }

                    if (typeName == "ResourceModule")
                    {
                        string resName = TryGetResourceName(type, mb);
                        bool isElectric = !string.IsNullOrEmpty(resName) &&
                                          resName.IndexOf("elect", StringComparison.OrdinalIgnoreCase) >= 0;
                        if (isElectric && overrides.ElectricCapacity > 0f)
                        {
                            TrySetDoubleOrFloatMember(type, mb, "wetMass", overrides.ElectricCapacity);
                        }
                        else if (!isElectric && overrides.FuelCapacity > 0f)
                        {
                            TrySetDoubleOrFloatMember(type, mb, "wetMass", overrides.FuelCapacity);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Debug.LogWarning("[CompositeParts] PropertyOverrides warning: " + ex.Message);
            }
        }

        private static string TryGetResourceName(Type type, object instance)
        {
            FieldInfo f = type.GetField("resourceType", AnyFlags);
            if (f != null)
            {
                object val = f.GetValue(instance);
                if (val != null)
                {
                    PropertyInfo nameProp = val.GetType().GetProperty("name", AnyFlags);
                    if (nameProp != null) return nameProp.GetValue(val, null) as string;
                    return val.ToString();
                }
            }
            return null;
        }

        private static void TrySetFloatMember(
            Type type,
            object instance,
            string memberName,
            float value,
            bool onlyIfNamedExact,
            string contains)
        {
            FieldInfo field = type.GetField(memberName, AnyFlags);
            if (field != null && field.FieldType == typeof(float))
            {
                field.SetValue(instance, value);
                return;
            }

            if (onlyIfNamedExact) return;

            if (!string.IsNullOrEmpty(contains))
            {
                FieldInfo[] fields = type.GetFields(AnyFlags);
                for (int i = 0; i < fields.Length; i++)
                {
                    if (fields[i].FieldType == typeof(float) &&
                        fields[i].Name.IndexOf(memberName, StringComparison.OrdinalIgnoreCase) >= 0 &&
                        fields[i].Name.IndexOf(contains, StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        fields[i].SetValue(instance, value);
                        return;
                    }
                }
            }
        }

        private static void TryMultiplyFloatMember(Type type, object instance, string memberName, float factor)
        {
            FieldInfo field = type.GetField(memberName, AnyFlags);
            if (field != null && field.FieldType == typeof(float))
            {
                float current = (float)field.GetValue(instance);
                field.SetValue(instance, current * factor);
            }
        }

        private static void TrySetDoubleOrFloatMember(Type type, object instance, string memberName, float value)
        {
            FieldInfo field = type.GetField(memberName, AnyFlags);
            if (field == null) return;
            object cur = field.GetValue(instance);
            if (cur is Double_Reference dRef)
            {
                dRef.Value = value;
            }
            else if (cur is Float_Reference fRef)
            {
                fRef.Value = value;
            }
            else if (field.FieldType == typeof(double))
            {
                field.SetValue(instance, (double)value);
            }
            else if (field.FieldType == typeof(float))
            {
                field.SetValue(instance, value);
            }
        }
    }

    /// <summary>
    /// Lightweight runtime animator supporting Extend (panels/booms),
    /// Grow (inflatables), Rotate (arms/dishes), and Pulse (beacons).
    /// </summary>
    public class CompositeAnimator : MonoBehaviour
    {
        private class AnimChannel
        {
            public CompositeAnimationSpec Spec;
            public Transform Target;
            public Vector3 RestPos;
            public Vector3 RestScale;
            public float RestAngle;
            public float Progress;
            public float TargetProgress;
            public int LastTriggerFrame = -1;
        }

        private readonly List<AnimChannel> _channels = new List<AnimChannel>();

        public int ChannelCount => _channels.Count;

        public void Initialize(CompositeSubPartState[] subStates, List<CompositeAnimationSpec> specs)
        {
            // Restore previous rest transforms before re-initializing to avoid drift
            for (int i = 0; i < _channels.Count; i++)
            {
                AnimChannel existing = _channels[i];
                if (existing.Target != null)
                {
                    existing.Target.localPosition = existing.RestPos;
                    existing.Target.localScale = existing.RestScale;
                    existing.Target.localEulerAngles = new Vector3(0f, 0f, existing.RestAngle);
                }
            }

            _channels.Clear();
            if (specs == null || subStates == null || specs.Count == 0 || subStates.Length == 0) return;

            for (int s = 0; s < specs.Count; s++)
            {
                CompositeAnimationSpec spec = specs[s];
                if (spec == null) continue;

                for (int i = 0; i < subStates.Length; i++)
                {
                    CompositeSubPartState state = subStates[i];
                    if (state == null) continue;
                    if (spec.TargetSubPartIndex != -1 && state.SubPartIndex != spec.TargetSubPartIndex) continue;

                    Transform t = state.transform;
                    float initial = spec.StartDeployed ? 1f : 0f;
                    AnimChannel ch = new AnimChannel
                    {
                        Spec = spec,
                        Target = t,
                        RestPos = t.localPosition,
                        RestScale = t.localScale,
                        RestAngle = t.localEulerAngles.z,
                        Progress = initial,
                        TargetProgress = initial
                    };
                    _channels.Add(ch);
                }
            }

            // Immediately apply initial pose so StartDeployed parts appear deployed on frame 0
            for (int i = 0; i < _channels.Count; i++)
            {
                AnimChannel ch = _channels[i];
                if (ch.Spec.Type != CompositeAnimationType.Pulse && ch.Spec.StartDeployed)
                {
                    ApplyChannelTransform(ch, ApplyEasing(ch.Progress, ch.Spec.Easing));
                }
            }
        }

        public void Trigger(CompositeAnimationTrigger trigger, string animId = null)
        {
            int frame = Time.frameCount;
            for (int i = 0; i < _channels.Count; i++)
            {
                AnimChannel ch = _channels[i];
                if (ch.Spec.Trigger != trigger && trigger != CompositeAnimationTrigger.ManualToggle) continue;
                if (!string.IsNullOrEmpty(animId) && ch.Spec.Id != animId) continue;
                // Deduplicate same-frame triggers (e.g., controller auto-trigger + mod SubscribeActivation callback)
                if (ch.LastTriggerFrame == frame) continue;
                ch.LastTriggerFrame = frame;

                if (ch.Spec.ReverseOnSecondClick)
                {
                    ch.TargetProgress = ch.TargetProgress >= 0.5f ? 0f : 1f;
                }
                else
                {
                    ch.TargetProgress = 1f;
                }
            }
        }

        private void Update()
        {
            float dt = Time.deltaTime;
            for (int i = 0; i < _channels.Count; i++)
            {
                AnimChannel ch = _channels[i];
                if (ch.Target == null) continue;

                float dur = Mathf.Max(0.15f, ch.Spec.DurationSeconds);

                if (ch.Spec.Type == CompositeAnimationType.Pulse)
                {
                    float wave = Mathf.Sin((Time.time / dur) * Mathf.PI * 2f);
                    float s = 1f + wave * ch.Spec.PulseAmplitude;
                    ch.Target.localScale = new Vector3(ch.RestScale.x * s, ch.RestScale.y * s, ch.RestScale.z);
                    continue;
                }

                if (ch.Spec.Trigger == CompositeAnimationTrigger.Loop)
                {
                    ch.Progress = Mathf.PingPong(Time.time / dur, 1f);
                    ApplyChannelTransform(ch, ApplyEasing(ch.Progress, ch.Spec.Easing));
                    continue;
                }

                if (Mathf.Approximately(ch.Progress, ch.TargetProgress)) continue;

                ch.Progress = Mathf.MoveTowards(ch.Progress, ch.TargetProgress, dt / dur);
                ApplyChannelTransform(ch, ApplyEasing(ch.Progress, ch.Spec.Easing));
            }
        }

        private static void ApplyChannelTransform(AnimChannel ch, float eased)
        {
            if (ch.Target == null) return;
            switch (ch.Spec.Type)
            {
                case CompositeAnimationType.Extend:
                    ch.Target.localPosition = ch.RestPos + new Vector3(
                        ch.Spec.ExtendOffset.x * eased,
                        ch.Spec.ExtendOffset.y * eased,
                        0f);
                    break;
                case CompositeAnimationType.Grow:
                    float sx = Mathf.Lerp(ch.Spec.FromScale.x, ch.Spec.ToScale.x, eased);
                    float sy = Mathf.Lerp(ch.Spec.FromScale.y, ch.Spec.ToScale.y, eased);
                    ch.Target.localScale = new Vector3(
                        ch.RestScale.x * sx,
                        ch.RestScale.y * sy,
                        ch.RestScale.z);
                    break;
                case CompositeAnimationType.Rotate:
                    ch.Target.localEulerAngles = new Vector3(
                        0f,
                        0f,
                        ch.RestAngle + ch.Spec.RotateDegrees * eased);
                    break;
            }
        }

        private static float ApplyEasing(float t, CompositeAnimationEasing easing)
        {
            t = Mathf.Clamp01(t);
            switch (easing)
            {
                case CompositeAnimationEasing.EaseInOut:
                    return t < 0.5f ? 2f * t * t : 1f - Mathf.Pow(-2f * t + 2f, 2f) / 2f;
                case CompositeAnimationEasing.EaseOutCubic:
                    return 1f - Mathf.Pow(1f - t, 3f);
                case CompositeAnimationEasing.EaseOutBack:
                    const float c1 = 1.70158f;
                    const float c3 = c1 + 1f;
                    return 1f + c3 * Mathf.Pow(t - 1f, 3f) + c1 * Mathf.Pow(t - 1f, 2f);
                default:
                    return t;
            }
        }
    }
}
