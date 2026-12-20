import { CompositePartDefinition, CompositePartOptions, CompositePartsSettingsData } from './types';

function escapeCSharpString(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n');
}

function toSafeClassName(modId: string): string {
  const cleaned = modId.replace(/[^a-zA-Z0-9_]/g, '');
  if (!cleaned) return 'GeneratedCompositeMod';
  return /^[0-9]/.test(cleaned) ? `Mod${cleaned}` : cleaned;
}

function fmtFloat(n: number): string {
  if (!Number.isFinite(n)) return '0f';
  return Number.isInteger(n) ? `${n}f` : `${n.toFixed(2)}f`;
}

export function generateManifestJson(options: CompositePartOptions): string {
  const manifest = {
    OwnerModId: options.ownerModId.trim() || 'CompositeParts',
    PartId: options.partId.trim() || 'composite_part',
    DisplayName: options.displayName.trim() || options.partId,
    Description: options.description,
    Category: options.category.trim() || 'Composite',
    BlueprintFile: options.blueprintFile.trim() || `${options.partId.trim() || 'composite_part'}.bp`,
    AnchorMode: options.anchorMode,
    RequireSingleConnectedComponent: options.requireSingleConnectedComponent,
    ForwardSubPartUseEvents: options.cosmeticOnly ? false : options.forwardSubPartUseEvents,
    Stageable: options.stageable,
    AllowOverlapWithoutClippingCheat: options.allowOverlapWithoutClippingCheat,
    ConnectSurfacesOnOverlap: options.connectSurfacesOnOverlap,
    MassOverride: options.massOverride,
    CosmeticOnly: options.cosmeticOnly,
    BlockedModules: options.blockedModules,
    PropertyOverrides: options.propertyOverrides.enabled
      ? {
          CenterOfMassOverride: options.propertyOverrides.centerOfMassEnabled
            ? { x: options.propertyOverrides.centerOfMassX, y: options.propertyOverrides.centerOfMassY }
            : null,
          HeatTolerance: options.propertyOverrides.heatTolerance,
          DragMultiplier: options.propertyOverrides.dragMultiplier,
          ImpactTolerance: options.propertyOverrides.impactTolerance,
          FuelCapacity: options.propertyOverrides.fuelCapacity,
          MaxTorque: options.propertyOverrides.maxTorque,
          ElectricCapacity: options.propertyOverrides.electricCapacity,
        }
      : null,
    Animations: options.animations.map((a) => ({
      Id: a.id,
      TargetSubPartIndex: a.targetSubPartIndex,
      Type: a.type,
      Trigger: a.trigger,
      DurationSeconds: a.durationSeconds,
      Easing: a.easing,
      ReverseOnSecondClick: a.reverseOnSecondClick,
      StartDeployed: a.startDeployed,
      ...(a.type === 'Extend' ? { ExtendOffset: a.extendOffset } : {}),
      ...(a.type === 'Grow' ? { FromScale: a.fromScale, ToScale: a.toScale } : {}),
      ...(a.type === 'Rotate' ? { RotateDegrees: a.rotateDegrees } : {}),
      ...(a.type === 'Pulse' ? { PulseAmplitude: a.pulseAmplitude } : {}),
    })),
    CustomMetadata: options.customMetadata,
  };
  return JSON.stringify(manifest, null, 2);
}

export function generateSettingsJson(settings: CompositePartsSettingsData): string {
  return JSON.stringify(settings, null, 2);
}

export function generateRegistrationCs(
  options: CompositePartOptions,
  definition: CompositePartDefinition | null
): string {
  const modId = options.ownerModId.trim() || 'MyCompositeMod';
  const namespaceName = toSafeClassName(modId);
  const className = `${namespaceName}Entry`;
  const partId = options.partId.trim() || 'composite_part';
  const displayName = options.displayName.trim() || partId;
  const description = options.description || '';
  const category = options.category.trim() || 'Composite';
  const blueprintFile = options.blueprintFile.trim() || `${partId}.bp`;
  const subCount = definition ? definition.subParts.length : 0;

  const metaEntries = Object.entries(options.customMetadata);
  const metadataBlock =
    metaEntries.length > 0
      ? `new Dictionary<string, string>\n                    {\n${metaEntries
          .map(([k, v]) => `                        { "${escapeCSharpString(k)}", "${escapeCSharpString(v)}" }`)
          .join(',\n')}\n                    }`
      : 'new Dictionary<string, string>()';

  const blockedBlock =
    options.blockedModules.length > 0
      ? `new[] { ${options.blockedModules.map((m) => `"${m}"`).join(', ')} }`
      : 'new string[0]';

  const propBlock = options.propertyOverrides.enabled
    ? `new CompositePropertyOverrides\n                    {\n                        HeatTolerance = ${fmtFloat(
        options.propertyOverrides.heatTolerance
      )},\n                        DragMultiplier = ${fmtFloat(
        options.propertyOverrides.dragMultiplier
      )},\n                        ImpactTolerance = ${fmtFloat(
        options.propertyOverrides.impactTolerance
      )},\n                        FuelCapacity = ${fmtFloat(
        options.propertyOverrides.fuelCapacity
      )},\n                        MaxTorque = ${fmtFloat(
        options.propertyOverrides.maxTorque
      )},\n                        ElectricCapacity = ${fmtFloat(
        options.propertyOverrides.electricCapacity
      )}${
        options.propertyOverrides.centerOfMassEnabled
          ? `,\n                        CenterOfMassOverride = new UnityEngine.Vector2(${fmtFloat(
              options.propertyOverrides.centerOfMassX
            )}, ${fmtFloat(options.propertyOverrides.centerOfMassY)})`
          : ''
      }\n                    }`
    : 'null';

  const animBlock =
    options.animations.length > 0
      ? `new List<CompositeAnimationSpec>\n                    {\n${options.animations
          .map(
            (a) =>
              `                        new CompositeAnimationSpec {\n` +
              `                            Id = "${escapeCSharpString(a.id)}",\n` +
              `                            TargetSubPartIndex = ${a.targetSubPartIndex},\n` +
              `                            Type = CompositeAnimationType.${a.type},\n` +
              `                            Trigger = CompositeAnimationTrigger.${a.trigger},\n` +
              `                            DurationSeconds = ${fmtFloat(a.durationSeconds)},\n` +
              `                            Easing = CompositeAnimationEasing.${a.easing},\n` +
              `                            ReverseOnSecondClick = ${a.reverseOnSecondClick ? 'true' : 'false'},\n` +
              `                            ExtendOffset = new UnityEngine.Vector2(${fmtFloat(a.extendOffset.x)}, ${fmtFloat(a.extendOffset.y)}),\n` +
              `                            FromScale = new UnityEngine.Vector2(${fmtFloat(a.fromScale.x)}, ${fmtFloat(a.fromScale.y)}),\n` +
              `                            ToScale = new UnityEngine.Vector2(${fmtFloat(a.toScale.x)}, ${fmtFloat(a.toScale.y)}),\n` +
              `                            RotateDegrees = ${fmtFloat(a.rotateDegrees)}\n` +
              `                        }`
          )
          .join(',\n')}\n                    }`
      : 'new List<CompositeAnimationSpec>()';

  const scienceYield = options.customMetadata.scienceYield ?? '25';

  return `using System.Collections.Generic;
using System.IO;
using CompositeParts.API;
using ModLoader;
using SFS.UI;

namespace ${namespaceName}
{
    public class ${className} : Mod
    {
        public override string ModNameID => "${escapeCSharpString(modId)}";
        public override string DisplayName => "${escapeCSharpString(displayName)} Mod";
        public override string Author => "YourName";
        public override string MinimumGameVersionNecessary => "1.5.9";
        public override string ModVersion => "1.1.0";
        public override string Description => "Uses CompositeParts to merge ${subCount} parts into ${escapeCSharpString(partId)}.";

        private readonly Dictionary<string, string> _dependencies = new Dictionary<string, string>
        {
            { "CompositeParts", "1.1.0" }
        };
        public override Dictionary<string, string> Dependencies => _dependencies;

        public override void Load()
        {
            string bpPath = Path.Combine(ModFolder, "Blueprints", "${escapeCSharpString(blueprintFile)}");

            CompositePartsAPI.RegisterFromBlueprintFile(
                modId: ModNameID,
                partId: "${escapeCSharpString(partId)}",
                blueprintPath: bpPath,
                options: new CompositePartOptions
                {
                    DisplayName = "${escapeCSharpString(displayName)}",
                    Description = "${escapeCSharpString(description)}",
                    Category = "${escapeCSharpString(category)}",
                    AnchorMode = CompositeAnchorMode.${options.anchorMode},
                    RequireSingleConnectedComponent = ${options.requireSingleConnectedComponent ? 'true' : 'false'},
                    ForwardSubPartUseEvents = ${options.cosmeticOnly ? 'false' : options.forwardSubPartUseEvents ? 'true' : 'false'},
                    Stageable = ${options.stageable ? 'true' : 'false'},
                    AllowOverlapWithoutClippingCheat = ${options.allowOverlapWithoutClippingCheat ? 'true' : 'false'},
                    ConnectSurfacesOnOverlap = ${options.connectSurfacesOnOverlap ? 'true' : 'false'},
                    MassOverride = ${fmtFloat(options.massOverride)},
                    CosmeticOnly = ${options.cosmeticOnly ? 'true' : 'false'},
                    BlockedModules = ${blockedBlock},
                    PropertyOverrides = ${propBlock},
                    Animations = ${animBlock},
                    CustomMetadata = ${metadataBlock}
                }
            );

            CompositePartsAPI.SubscribeActivation("${escapeCSharpString(partId)}", ctx =>
            {
                if (ctx.Rocket == null) return;
                // Trigger any OnUse animations bound to this composite part
                ctx.RootPart.GetComponent<CompositeParts.Core.CompositeAnimator>()?.Trigger(
                    CompositeAnimationTrigger.OnUse
                );

                double alt = ctx.Rocket.location.position.Value.magnitude - ctx.Rocket.location.planet.Value.Radius;
                if (alt < 30000.0) { MsgDrawer.main?.Log("Reach space (>30km) to run experiment."); return; }
                MsgDrawer.main?.Log("${escapeCSharpString(displayName)}: +${escapeCSharpString(scienceYield)} Science collected!");
            });
        }
    }
}
`;
}

export function generateRuntimeExtensionCs(): string {
  return `// Drop into CompositeParts/Core/CompositeFeatureAndAnimator.cs and build with MSBuild / Rider (.NET 4.8)
using System;
using System.Collections.Generic;
using UnityEngine;
using SFS.Parts;

namespace CompositeParts.API
{
    public enum CompositeAnimationType { Extend = 0, Grow = 1, Rotate = 2, Pulse = 3 }
    public enum CompositeAnimationTrigger { ManualToggle = 0, OnUse = 1, OnStage = 2, Loop = 3 }
    public enum CompositeAnimationEasing { Linear = 0, EaseInOut = 1, EaseOutCubic = 2, EaseOutBack = 3 }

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
    }
}

namespace CompositeParts.Core
{
    using CompositeParts.API;

    /// <summary>
    /// Strips gameplay modules from welded sub-parts so BP-edited children
    /// act purely as visuals/textures unless explicitly allowed.
    /// </summary>
    public static class CompositeFeatureFilter
    {
        private static readonly HashSet<string> DefaultBlockedTypeNames = new HashSet<string>(StringComparer.Ordinal)
        {
            "ParachuteModule", "ResourceModule", "EngineModule", "SolarPanelModule",
            "DockingPortModule", "SeparatorModule", "BoosterModule", "HeatShieldModule",
            "RcsModule", "LandingLegModule", "ControlModule", "WheelModule"
        };

        public static void ApplyFeatureBlocking(GameObject compositeRoot, bool cosmeticOnly, string[] blockedModules)
        {
            if (compositeRoot == null) return;
            HashSet<string> blockSet = new HashSet<string>(StringComparer.Ordinal);

            if (cosmeticOnly)
            {
                foreach (string name in DefaultBlockedTypeNames) blockSet.Add(name);
            }
            if (blockedModules != null)
            {
                foreach (string name in blockedModules)
                {
                    if (!string.IsNullOrEmpty(name)) blockSet.Add(name);
                }
            }

            if (blockSet.Count == 0) return;

            MonoBehaviour[] behaviours = compositeRoot.GetComponentsInChildren<MonoBehaviour>(true);
            foreach (MonoBehaviour mb in behaviours)
            {
                if (mb == null) continue;
                if (mb.gameObject == compositeRoot && mb is Part) continue;

                string typeName = mb.GetType().Name;
                if (blockSet.Contains(typeName))
                {
                    UnityEngine.Object.DestroyImmediate(mb);
                }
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
        }

        private readonly List<AnimChannel> _channels = new List<AnimChannel>();

        public void Initialize(CompositeSubPartState[] subStates, List<CompositeAnimationSpec> specs)
        {
            _channels.Clear();
            if (specs == null || subStates == null) return;

            foreach (CompositeAnimationSpec spec in specs)
            {
                foreach (CompositeSubPartState state in subStates)
                {
                    if (spec.TargetSubPartIndex != -1 && state.SubPartIndex != spec.TargetSubPartIndex) continue;
                    Transform t = state.transform;
                    float initial = spec.StartDeployed ? 1f : 0f;
                    _channels.Add(new AnimChannel
                    {
                        Spec = spec,
                        Target = t,
                        RestPos = t.localPosition,
                        RestScale = t.localScale,
                        RestAngle = t.localEulerAngles.z,
                        Progress = initial,
                        TargetProgress = initial
                    });
                }
            }
        }

        public void Trigger(CompositeAnimationTrigger trigger, string animId = null)
        {
            foreach (AnimChannel ch in _channels)
            {
                if (ch.Spec.Trigger != trigger && trigger != CompositeAnimationTrigger.ManualToggle) continue;
                if (!string.IsNullOrEmpty(animId) && ch.Spec.Id != animId) continue;

                if (ch.Spec.ReverseOnSecondClick)
                    ch.TargetProgress = ch.TargetProgress >= 0.5f ? 0f : 1f;
                else
                    ch.TargetProgress = 1f;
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

                ch.Progress = Mathf.MoveTowards(ch.Progress, ch.TargetProgress, dt / dur);
                float e = ApplyEasing(ch.Progress, ch.Spec.Easing);

                switch (ch.Spec.Type)
                {
                    case CompositeAnimationType.Extend:
                        ch.Target.localPosition = ch.RestPos + new Vector3(ch.Spec.ExtendOffset.x * e, ch.Spec.ExtendOffset.y * e, 0f);
                        break;
                    case CompositeAnimationType.Grow:
                        float sx = Mathf.Lerp(ch.Spec.FromScale.x, ch.Spec.ToScale.x, e);
                        float sy = Mathf.Lerp(ch.Spec.FromScale.y, ch.Spec.ToScale.y, e);
                        ch.Target.localScale = new Vector3(ch.RestScale.x * sx, ch.RestScale.y * sy, ch.RestScale.z);
                        break;
                    case CompositeAnimationType.Rotate:
                        ch.Target.localEulerAngles = new Vector3(0f, 0f, ch.RestAngle + ch.Spec.RotateDegrees * e);
                        break;
                }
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
`;
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
