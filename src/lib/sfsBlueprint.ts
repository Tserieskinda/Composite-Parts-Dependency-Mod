export type AnchorMode = 'centroid' | 'bottomCenter' | 'rootPart';
export type OverlapScope = 'allParts' | 'compositePartsOnly';

export interface SfsVector2 {
  x: number;
  y: number;
}

export interface SfsOrientation {
  x: number;
  y: number;
  z: number;
}

export interface SfsRawPart {
  n?: string;
  p?: Partial<SfsVector2>;
  o?: Partial<SfsOrientation>;
  t?: string | number;
  N?: Record<string, number>;
  B?: Record<string, boolean>;
  T?: Record<string, string>;
}

export interface SfsRawJoint {
  a: number;
  b: number;
}

export interface SfsBlueprint {
  center?: number;
  parts: SfsRawPart[];
  stages?: unknown[];
  joints?: SfsRawJoint[];
  rotation?: number;
  offset?: Partial<SfsVector2>;
}

export interface SubPartRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface CompiledSubPart {
  index: number;
  partName: string;
  rawPosition: SfsVector2;
  localPosition: SfsVector2;
  orientation: SfsOrientation;
  width: number;
  height: number;
  estimatedMass: number;
  bounds: SubPartRect;
  componentId: number;
  numberVars: Record<string, number>;
  toggleVars: Record<string, boolean>;
  textVars: Record<string, string>;
}

export interface JointEdge {
  a: number;
  b: number;
  inferredFromOverlap: boolean;
}

export interface CompositeHooksConfig {
  onPartActivated: boolean;
  onOrbitReached: boolean;
  onScienceCollected: boolean;
  forwardSubPartUseEvents: boolean;
}

export interface CompositePartConfig {
  partId: string;
  displayName: string;
  description: string;
  category: string;
  ownerModId: string;
  anchorMode: AnchorMode;
  requireSingleConnected: boolean;
  massOverride: number | null;
  scienceYield: number;
  allowOverlapWithoutClipping: boolean;
  connectSurfacesOnOverlap: boolean;
  overlapScope: OverlapScope;
  hooks: CompositeHooksConfig;
}

export interface CompiledCompositePart {
  partId: string;
  runtimePartName: string;
  subParts: CompiledSubPart[];
  joints: JointEdge[];
  connectedComponentCount: number;
  isSingleConnectedAssembly: boolean;
  totalMass: number;
  centerOfMass: SfsVector2;
  bounds: SubPartRect;
  anchorOffset: SfsVector2;
}

const OVERLAP_TOLERANCE_METERS = 0.08;

export function toRuntimePartName(partId: string): string {
  const cleaned = partId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!cleaned) return 'cp_custom_part';
  return cleaned.startsWith('cp_') ? cleaned : `cp_${cleaned}`;
}

export function parseSfsBlueprint(jsonText: string): SfsBlueprint {
  const parsed = JSON.parse(jsonText) as Partial<SfsBlueprint>;
  if (!parsed || !Array.isArray(parsed.parts) || parsed.parts.length === 0) {
    throw new Error('Blueprint JSON must contain a non-empty "parts" array.');
  }
  return {
    center: typeof parsed.center === 'number' ? parsed.center : 10,
    parts: parsed.parts,
    stages: Array.isArray(parsed.stages) ? parsed.stages : [],
    joints: Array.isArray(parsed.joints) ? parsed.joints : [],
    rotation: typeof parsed.rotation === 'number' ? parsed.rotation : 0,
    offset: parsed.offset ?? { x: 0, y: 0 },
  };
}

export function estimateSubPartDimensions(raw: SfsRawPart): {
  width: number;
  height: number;
  orientation: SfsOrientation;
} {
  const numVars = raw.N ?? {};
  const partName = raw.n ?? 'Fuel Tank';

  let baseW = 1.0;
  let baseH = 1.0;

  if (typeof numVars.width_original === 'number') {
    baseW = Math.max(0.15, numVars.width_original);
  } else if (typeof numVars.size === 'number') {
    baseW = Math.max(0.15, numVars.size);
  } else if (partName.toLowerCase().includes('strut')) {
    baseW = 0.4;
  } else if (partName.toLowerCase().includes('solar')) {
    baseW = 0.4;
  }

  if (typeof numVars.height === 'number') {
    baseH = Math.max(0.15, numVars.height);
  } else if (partName.toLowerCase().includes('probe')) {
    baseH = 0.75;
  } else if (partName.toLowerCase().includes('parachute')) {
    baseH = 0.45;
  } else if (partName.toLowerCase().includes('docking')) {
    baseH = 0.35;
  }

  const ox = raw.o?.x !== undefined && Math.abs(raw.o.x) > 0.01 ? raw.o.x : 1;
  const oy = raw.o?.y !== undefined && Math.abs(raw.o.y) > 0.01 ? raw.o.y : 1;
  const oz = raw.o?.z ?? 0;

  return {
    width: baseW * Math.abs(ox),
    height: baseH * Math.abs(oy),
    orientation: { x: ox, y: oy, z: oz },
  };
}

export function computeRotatedRect(center: SfsVector2, width: number, height: number, angleDeg: number): SubPartRect {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));

  const rotW = width * cos + height * sin;
  const rotH = width * sin + height * cos;

  return {
    minX: center.x - rotW * 0.5,
    minY: center.y - rotH * 0.5,
    maxX: center.x + rotW * 0.5,
    maxY: center.y + rotH * 0.5,
    width: rotW,
    height: rotH,
  };
}

function rectsOverlap(a: SubPartRect, b: SubPartRect, margin: number): boolean {
  return (
    a.minX - margin <= b.maxX &&
    a.maxX + margin >= b.minX &&
    a.minY - margin <= b.maxY &&
    a.maxY + margin >= b.minY
  );
}

export function compileBlueprintToComposite(
  blueprint: SfsBlueprint,
  config: CompositePartConfig
): CompiledCompositePart {
  if (!blueprint.parts || blueprint.parts.length === 0) {
    throw new Error('Cannot compile an empty blueprint.');
  }

  const rawSubs = blueprint.parts.map((raw, index) => {
    const pos: SfsVector2 = {
      x: typeof raw.p?.x === 'number' ? raw.p.x : 0,
      y: typeof raw.p?.y === 'number' ? raw.p.y : 0,
    };
    const dims = estimateSubPartDimensions(raw);
    const bounds = computeRotatedRect(pos, dims.width, dims.height, dims.orientation.z);
    const area = Math.max(0.05, dims.width * dims.height);
    const estimatedMass = Number(Math.min(50, Math.max(0.04, area * 0.22)).toFixed(3));

    return {
      index,
      partName: raw.n?.trim() || 'Fuel Tank',
      rawPosition: pos,
      orientation: dims.orientation,
      width: dims.width,
      height: dims.height,
      estimatedMass,
      bounds,
      numberVars: raw.N ?? {},
      toggleVars: raw.B ?? {},
      textVars: raw.T ?? {},
    };
  });

  // Connectivity graph: explicit joints + geometric proximity for BP-edited overlapping parts
  const edgeKeys = new Set<string>();
  const joints: JointEdge[] = [];

  const pushEdge = (a: number, b: number, inferred: boolean) => {
    if (a < 0 || b < 0 || a >= rawSubs.length || b >= rawSubs.length || a === b) return;
    const min = Math.min(a, b);
    const max = Math.max(a, b);
    const key = `${min}:${max}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    joints.push({ a: min, b: max, inferredFromOverlap: inferred });
  };

  for (const j of blueprint.joints ?? []) {
    pushEdge(j.a, j.b, false);
  }

  for (let i = 0; i < rawSubs.length; i++) {
    for (let j = i + 1; j < rawSubs.length; j++) {
      if (rectsOverlap(rawSubs[i].bounds, rawSubs[j].bounds, OVERLAP_TOLERANCE_METERS)) {
        pushEdge(i, j, true);
      }
    }
  }

  // BFS connected components
  const adj: number[][] = Array.from({ length: rawSubs.length }, () => []);
  for (const e of joints) {
    adj[e.a].push(e.b);
    adj[e.b].push(e.a);
  }

  const componentIds = new Array<number>(rawSubs.length).fill(-1);
  let componentCount = 0;
  for (let start = 0; start < rawSubs.length; start++) {
    if (componentIds[start] !== -1) continue;
    const queue = [start];
    componentIds[start] = componentCount;
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const next of adj[curr]) {
        if (componentIds[next] === -1) {
          componentIds[next] = componentCount;
          queue.push(next);
        }
      }
    }
    componentCount++;
  }

  // World bounds & Center of Mass
  let minX = rawSubs[0].bounds.minX;
  let minY = rawSubs[0].bounds.minY;
  let maxX = rawSubs[0].bounds.maxX;
  let maxY = rawSubs[0].bounds.maxY;
  let totalMass = 0;
  let weightedX = 0;
  let weightedY = 0;

  for (const sub of rawSubs) {
    minX = Math.min(minX, sub.bounds.minX);
    minY = Math.min(minY, sub.bounds.minY);
    maxX = Math.max(maxX, sub.bounds.maxX);
    maxY = Math.max(maxY, sub.bounds.maxY);
    totalMass += sub.estimatedMass;
    weightedX += sub.rawPosition.x * sub.estimatedMass;
    weightedY += sub.rawPosition.y * sub.estimatedMass;
  }

  const effectiveMass = config.massOverride && config.massOverride > 0 ? config.massOverride : Number(totalMass.toFixed(3));
  const worldCom: SfsVector2 = {
    x: totalMass > 0 ? weightedX / totalMass : (minX + maxX) / 2,
    y: totalMass > 0 ? weightedY / totalMass : (minY + maxY) / 2,
  };

  let anchorOffset: SfsVector2;
  if (config.anchorMode === 'bottomCenter') {
    anchorOffset = { x: (minX + maxX) / 2, y: minY };
  } else if (config.anchorMode === 'rootPart') {
    anchorOffset = { x: rawSubs[0].rawPosition.x, y: rawSubs[0].rawPosition.y };
  } else {
    anchorOffset = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  }

  const subParts: CompiledSubPart[] = rawSubs.map((sub, idx) => {
    const localPos = {
      x: Number((sub.rawPosition.x - anchorOffset.x).toFixed(4)),
      y: Number((sub.rawPosition.y - anchorOffset.y).toFixed(4)),
    };
    const localBounds = computeRotatedRect(localPos, sub.width, sub.height, sub.orientation.z);
    return {
      index: sub.index,
      partName: sub.partName,
      rawPosition: sub.rawPosition,
      localPosition: localPos,
      orientation: sub.orientation,
      width: sub.width,
      height: sub.height,
      estimatedMass: sub.estimatedMass,
      bounds: localBounds,
      componentId: componentIds[idx],
      numberVars: sub.numberVars,
      toggleVars: sub.toggleVars,
      textVars: sub.textVars,
    };
  });

  const localAssemblyBounds: SubPartRect = {
    minX: Number((minX - anchorOffset.x).toFixed(3)),
    minY: Number((minY - anchorOffset.y).toFixed(3)),
    maxX: Number((maxX - anchorOffset.x).toFixed(3)),
    maxY: Number((maxY - anchorOffset.y).toFixed(3)),
    width: Number((maxX - minX).toFixed(3)),
    height: Number((maxY - minY).toFixed(3)),
  };

  return {
    partId: config.partId,
    runtimePartName: toRuntimePartName(config.partId),
    subParts,
    joints,
    connectedComponentCount: componentCount,
    isSingleConnectedAssembly: componentCount === 1,
    totalMass: effectiveMass,
    centerOfMass: {
      x: Number((worldCom.x - anchorOffset.x).toFixed(3)),
      y: Number((worldCom.y - anchorOffset.y).toFixed(3)),
    },
    bounds: localAssemblyBounds,
    anchorOffset: {
      x: Number(anchorOffset.x.toFixed(3)),
      y: Number(anchorOffset.y.toFixed(3)),
    },
  };
}

export function generateCompositeManifestJson(config: CompositePartConfig): string {
  const anchorMap: Record<AnchorMode, string> = {
    centroid: 'Centroid',
    bottomCenter: 'BottomCenter',
    rootPart: 'RootPart',
  };

  const manifest = {
    OwnerModId: config.ownerModId || 'CareerScienceMod',
    PartId: config.partId,
    DisplayName: config.displayName,
    Description: config.description,
    Category: config.category,
    BlueprintFile: `${config.partId}.bp`,
    AnchorMode: anchorMap[config.anchorMode],
    RequireSingleConnectedComponent: config.requireSingleConnected,
    ForwardSubPartUseEvents: config.hooks.forwardSubPartUseEvents,
    AllowOverlapWithoutClippingCheat: config.allowOverlapWithoutClipping,
    ConnectSurfacesOnOverlap: config.connectSurfacesOnOverlap,
    MassOverride: config.massOverride ?? -1,
    CustomMetadata: {
      scienceYield: String(config.scienceYield),
      emitOrbitHook: String(config.hooks.onOrbitReached),
      overlapScope: config.overlapScope,
    },
  };

  return JSON.stringify(manifest, null, 2);
}

export function generateDependentModSnippet(
  compiled: CompiledCompositePart,
  config: CompositePartConfig
): string {
  const anchorEnum =
    config.anchorMode === 'bottomCenter'
      ? 'CompositeAnchorMode.BottomCenter'
      : config.anchorMode === 'rootPart'
      ? 'CompositeAnchorMode.RootPart'
      : 'CompositeAnchorMode.Centroid';

  const includeGlobalOverlapOverride = config.overlapScope === 'allParts';

  const safeModClass = (config.ownerModId || 'CareerScienceMod').replace(/[^a-zA-Z0-9_]/g, '') || 'CareerScienceMod';
  const lines: string[] = [
    'using System.Collections.Generic;',
    'using System.IO;',
    'using CompositeParts.API;',
    ...(includeGlobalOverlapOverride ? ['using CompositeParts.Core;'] : []),
    'using ModLoader;',
    'using SFS.UI;',
    '',
    `namespace ${safeModClass}`,
    '{',
    `    public class ${safeModClass}Entry : Mod`,
    '    {',
    `        public override string ModNameID => "${config.ownerModId || 'CareerScienceMod'}";`,
    `        public override string DisplayName => "${config.displayName} Mod";`,
    '        public override string Author => "YourName";',
    '        public override string MinimumGameVersionNecessary => "1.5.9";',
    '        public override string ModVersion => "1.0.0";',
    `        public override string Description => "Uses CompositeParts to merge ${compiled.subParts.length} parts into ${compiled.partId}.";`,
    '',
    '        private readonly Dictionary<string, string> _dependencies = new Dictionary<string, string>',
    '        {',
    '            { "CompositeParts", "1.0.0" }',
    '        };',
    '        public override Dictionary<string, string> Dependencies => _dependencies;',
    '',
    '        public override void Load()',
    '        {',
    ...(includeGlobalOverlapOverride
      ? [
          '            CompositePartsAPI.ConfigureOverlapBehavior(',
          `                allowOverlapWithoutClippingCheat: ${config.allowOverlapWithoutClipping ? 'true' : 'false'},`,
          '                scope: CompositeOverlapScope.AllParts,',
          `                connectSurfacesOnOverlap: ${config.connectSurfacesOnOverlap ? 'true' : 'false'}`,
          '            );',
          '',
        ]
      : []),
    `            string bpPath = Path.Combine(ModFolder, "Blueprints", "${config.partId}.bp");`,
    '',
    '            CompositePartsAPI.RegisterFromBlueprintFile(',
    '                modId: ModNameID,',
    `                partId: "${config.partId}",`,
    '                blueprintPath: bpPath,',
    '                options: new CompositePartOptions',
    '                {',
    `                    DisplayName = "${config.displayName.replace(/"/g, '\\"')}",`,
    `                    Description = "${config.description.replace(/"/g, '\\"')}",`,
    `                    Category = "${config.category}",`,
    `                    AnchorMode = ${anchorEnum},`,
    `                    RequireSingleConnectedComponent = ${config.requireSingleConnected ? 'true' : 'false'},`,
    `                    ForwardSubPartUseEvents = ${config.hooks.forwardSubPartUseEvents ? 'true' : 'false'},`,
    '                    Stageable = true,',
    `                    AllowOverlapWithoutClippingCheat = ${config.allowOverlapWithoutClipping ? 'true' : 'false'},`,
    `                    ConnectSurfacesOnOverlap = ${config.connectSurfacesOnOverlap ? 'true' : 'false'},`,
    `                    MassOverride = ${config.massOverride && config.massOverride > 0 ? `${config.massOverride}f` : '-1f'},`,
    '                    CustomMetadata = new Dictionary<string, string>',
    '                    {',
    `                        { "scienceYield", "${config.scienceYield}" }`,
    '                    }',
    '                }',
    '            );',
  ];

  if (config.hooks.onPartActivated || config.hooks.onScienceCollected || config.hooks.onOrbitReached) {
    lines.push('');
    lines.push(`            CompositePartsAPI.SubscribeActivation("${config.partId}", ctx =>`);
    lines.push('            {');
    lines.push('                if (ctx.Rocket == null) return;');
    if (config.hooks.onOrbitReached) {
      lines.push('                double alt = ctx.Rocket.location.position.Value.magnitude - ctx.Rocket.location.planet.Value.Radius;');
      lines.push('                if (alt < 30000.0) { MsgDrawer.main?.Log("Reach space (>30km) to run experiment."); return; }');
    }
    if (config.hooks.onScienceCollected) {
      lines.push(`                MsgDrawer.main?.Log("${config.displayName}: +${config.scienceYield} Science collected!");`);
    } else {
      lines.push(`                MsgDrawer.main?.Log("${config.displayName} activated!");`);
    }
    lines.push('            });');
  }

  lines.push('        }');
  lines.push('    }');
  lines.push('}');

  return lines.join('\n');
}
