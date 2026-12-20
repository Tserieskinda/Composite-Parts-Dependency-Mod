import {
  CompositeAnchorMode,
  CompositeBurnData,
  CompositeJointEdge,
  CompositeOverlapScope,
  CompositePartDefinition,
  CompositePartOptions,
  CompositePartsSettingsData,
  CompositeSubPart,
  RawBlueprintJson,
  RawBlueprintPart,
  Rect,
  Vector2,
  Vector3,
} from './types';

export const OVERLAP_TOLERANCE_METERS = 0.08;
export const RUNTIME_PREFIX = 'cp_';

export function toRuntimePartName(partId: string): string {
  const trimmed = partId.trim();
  if (!trimmed) {
    throw new Error('partId cannot be empty.');
  }
  return trimmed.toLowerCase().startsWith(RUNTIME_PREFIX)
    ? trimmed
    : `${RUNTIME_PREFIX}${trimmed}`;
}

function makeRect(xMin: number, yMin: number, width: number, height: number): Rect {
  return {
    xMin,
    yMin,
    width,
    height,
    xMax: xMin + width,
    yMax: yMin + height,
    centerX: xMin + width * 0.5,
    centerY: yMin + height * 0.5,
  };
}

function expandRect(r: Rect, margin: number): Rect {
  return makeRect(r.xMin - margin, r.yMin - margin, r.width + margin * 2, r.height + margin * 2);
}

function unionRect(a: Rect, b: Rect): Rect {
  const xMin = Math.min(a.xMin, b.xMin);
  const yMin = Math.min(a.yMin, b.yMin);
  const xMax = Math.max(a.xMax, b.xMax);
  const yMax = Math.max(a.yMax, b.yMax);
  return makeRect(xMin, yMin, xMax - xMin, yMax - yMin);
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.xMin < b.xMax && a.xMax > b.xMin && a.yMin < b.yMax && a.yMax > b.yMin;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function readVector2(token?: { x?: number; y?: number }): Vector2 {
  if (!token) return { x: 0, y: 0 };
  return {
    x: typeof token.x === 'number' && Number.isFinite(token.x) ? token.x : 0,
    y: typeof token.y === 'number' && Number.isFinite(token.y) ? token.y : 0,
  };
}

function readVector3(token: { x?: number; y?: number; z?: number } | undefined, fallback: Vector3): Vector3 {
  if (!token) return { ...fallback };
  return {
    x: typeof token.x === 'number' && Number.isFinite(token.x) ? token.x : fallback.x,
    y: typeof token.y === 'number' && Number.isFinite(token.y) ? token.y : fallback.y,
    z: typeof token.z === 'number' && Number.isFinite(token.z) ? token.z : fallback.z,
  };
}

function readBurnData(obj?: RawBlueprintPart['burns']): CompositeBurnData | null {
  if (!obj) return null;
  return {
    angle: typeof obj.angle === 'number' && Number.isFinite(obj.angle) ? obj.angle : 0,
    intensity: typeof obj.intensity === 'number' && Number.isFinite(obj.intensity) ? obj.intensity : 0,
    x: typeof obj.x === 'number' && Number.isFinite(obj.x) ? obj.x : 0,
    top: typeof obj.top === 'string' ? obj.top : '',
    bottom: typeof obj.bottom === 'string' ? obj.bottom : '',
  };
}

function readNumberDict(obj?: Record<string, number | string>): Record<string, number> {
  const target: Record<string, number> = {};
  if (!obj || typeof obj !== 'object') return target;
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      target[key] = value;
    } else if (typeof value === 'string') {
      const parsed = Number.parseFloat(value);
      if (Number.isFinite(parsed)) {
        target[key] = parsed;
      }
    }
  }
  return target;
}

function readBoolDict(obj?: Record<string, boolean | string>): Record<string, boolean> {
  const target: Record<string, boolean> = {};
  if (!obj || typeof obj !== 'object') return target;
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'boolean') {
      target[key] = value;
    } else if (typeof value === 'string') {
      if (value.toLowerCase() === 'true') target[key] = true;
      else if (value.toLowerCase() === 'false') target[key] = false;
    }
  }
  return target;
}

function readStringDict(obj?: Record<string, string>): Record<string, string> {
  const target: Record<string, string> = {};
  if (!obj || typeof obj !== 'object') return target;
  for (const [key, value] of Object.entries(obj)) {
    if (value !== null && value !== undefined) {
      target[key] = String(value);
    }
  }
  return target;
}

function getDimensions(numberVariables: Record<string, number>): { width: number; height: number } {
  let width = 1.0;
  let height = 1.0;

  if (typeof numberVariables.width_original === 'number') {
    width = Math.max(0.0001, numberVariables.width_original);
  } else if (typeof numberVariables.size === 'number') {
    width = Math.max(0.0001, numberVariables.size);
  }

  if (typeof numberVariables.height === 'number') {
    height = Math.max(0.0001, numberVariables.height);
  }

  return { width, height };
}

export function estimateSubPartRect(
  position: Vector2,
  orientation: Vector3,
  numberVariables: Record<string, number>
): Rect {
  const { width, height } = getDimensions(numberVariables);
  const sx = Math.abs(orientation.x) > 0.00001 ? Math.abs(orientation.x) : 1;
  const sy = Math.abs(orientation.y) > 0.00001 ? Math.abs(orientation.y) : 1;

  const finalW = width * sx;
  const finalH = height * sy;

  const rad = (orientation.z * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));

  const rotW = finalW * cos + finalH * sin;
  const rotH = finalW * sin + finalH * cos;

  return makeRect(position.x - rotW * 0.5, position.y - rotH * 0.5, rotW, rotH);
}

export function estimateSubPartMass(
  orientation: Vector3,
  numberVariables: Record<string, number>
): number {
  let { width: w, height: h } = getDimensions(numberVariables);
  if (w <= 0) w = 0.0001;
  if (h <= 0) h = 0.0001;

  const sx = Math.abs(orientation.x) > 0.00001 ? Math.abs(orientation.x) : 1;
  const sy = Math.abs(orientation.y) > 0.00001 ? Math.abs(orientation.y) : 1;
  const area = w * h * sx * sy;
  return clamp(area * 0.22, 0.01, 50);
}

function addEdge(
  a: number,
  b: number,
  inferred: boolean,
  edges: CompositeJointEdge[],
  edgeSet: Set<string>
): void {
  const min = Math.min(a, b);
  const max = Math.max(a, b);
  const key = `${min}:${max}`;
  if (edgeSet.has(key)) return;
  edgeSet.add(key);
  edges.push({
    partIndexA: min,
    partIndexB: max,
    inferredFromOverlap: inferred,
  });
}

function assignConnectedComponents(
  nodeCount: number,
  edges: CompositeJointEdge[]
): { count: number; componentIds: number[] } {
  const adj: number[][] = Array.from({ length: nodeCount }, () => []);
  for (const edge of edges) {
    adj[edge.partIndexA].push(edge.partIndexB);
    adj[edge.partIndexB].push(edge.partIndexA);
  }

  const componentIds = new Array<number>(nodeCount).fill(-1);
  let components = 0;

  for (let start = 0; start < nodeCount; start++) {
    if (componentIds[start] !== -1) continue;
    const compId = components;
    components++;
    componentIds[start] = compId;
    const queue: number[] = [start];

    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const next of adj[curr]) {
        if (componentIds[next] === -1) {
          componentIds[next] = compId;
          queue.push(next);
        }
      }
    }
  }

  return { count: components, componentIds };
}

export function compileBlueprint(
  blueprintJson: string,
  options: CompositePartOptions
): { definition: CompositePartDefinition | null; error: string | null; validationWarning: string | null } {
  if (!blueprintJson.trim()) {
    return { definition: null, error: 'Blueprint JSON cannot be empty.', validationWarning: null };
  }

  let root: RawBlueprintJson;
  try {
    root = JSON.parse(blueprintJson) as RawBlueprintJson;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON syntax.';
    return { definition: null, error: `JSON Parse Error: ${message}`, validationWarning: null };
  }

  if (!root || !Array.isArray(root.parts) || root.parts.length === 0) {
    return { definition: null, error: 'Blueprint contains zero parts.', validationWarning: null };
  }

  const rawSubParts: CompositeSubPart[] = [];
  for (let i = 0; i < root.parts.length; i++) {
    const pObj = root.parts[i];
    if (!pObj || typeof pObj !== 'object') continue;

    const worldPosition = readVector2(pObj.p);
    const orientation = readVector3(pObj.o, { x: 1, y: 1, z: 0 });
    const numberVariables = readNumberDict(pObj.N);
    const toggleVariables = readBoolDict(pObj.B);
    const textVariables = readStringDict(pObj.T);
    const { width: rawWidth, height: rawHeight } = getDimensions(numberVariables);
    const worldRect = estimateSubPartRect(worldPosition, orientation, numberVariables);
    const estimatedMass = estimateSubPartMass(orientation, numberVariables);

    rawSubParts.push({
      index: rawSubParts.length,
      partName: pObj.n ?? 'Fuel Tank',
      localPosition: { ...worldPosition },
      worldPosition,
      orientation,
      numberVariables,
      toggleVariables,
      textVariables,
      burns: readBurnData(pObj.burns),
      estimatedRect: worldRect,
      worldRect,
      estimatedMass,
      componentId: 0,
      rawWidth,
      rawHeight,
    });
  }

  if (rawSubParts.length === 0) {
    return { definition: null, error: 'No valid part entries found in blueprint.', validationWarning: null };
  }

  const edges: CompositeJointEdge[] = [];
  const edgeSet = new Set<string>();

  if (Array.isArray(root.joints)) {
    for (const jObj of root.joints) {
      if (!jObj || typeof jObj !== 'object') continue;
      const a = typeof jObj.a === 'number' ? jObj.a : -1;
      const b = typeof jObj.b === 'number' ? jObj.b : -1;
      if (a >= 0 && b >= 0 && a < rawSubParts.length && b < rawSubParts.length && a !== b) {
        addEdge(a, b, false, edges, edgeSet);
      }
    }
  }

  const explicitJointCount = edges.length;

  for (let i = 0; i < rawSubParts.length; i++) {
    const rectA = expandRect(rawSubParts[i].worldRect, OVERLAP_TOLERANCE_METERS);
    for (let j = i + 1; j < rawSubParts.length; j++) {
      const rectB = rawSubParts[j].worldRect;
      if (rectsOverlap(rectA, rectB)) {
        addEdge(i, j, true, edges, edgeSet);
      }
    }
  }

  const inferredJointCount = edges.length - explicitJointCount;
  const { count: componentCount, componentIds } = assignConnectedComponents(rawSubParts.length, edges);

  for (let i = 0; i < rawSubParts.length; i++) {
    rawSubParts[i].componentId = componentIds[i];
  }

  // Aggregate bounds, mass, and CoM
  let worldBounds = rawSubParts[0].worldRect;
  let computedMass = 0;
  let weightedX = 0;
  let weightedY = 0;

  for (const sub of rawSubParts) {
    worldBounds = unionRect(worldBounds, sub.worldRect);
    computedMass += sub.estimatedMass;
    weightedX += sub.worldPosition.x * sub.estimatedMass;
    weightedY += sub.worldPosition.y * sub.estimatedMass;
  }

  if (computedMass <= 0.0001) computedMass = 0.1;
  const worldCenterOfMass: Vector2 = {
    x: weightedX / computedMass,
    y: weightedY / computedMass,
  };

  let anchorOffset: Vector2;
  switch (options.anchorMode) {
    case CompositeAnchorMode.BottomCenter:
      anchorOffset = { x: worldBounds.centerX, y: worldBounds.yMin };
      break;
    case CompositeAnchorMode.RootPart:
      anchorOffset = { ...rawSubParts[0].worldPosition };
      break;
    default:
      anchorOffset = { x: worldBounds.centerX, y: worldBounds.centerY };
      break;
  }

  for (const sub of rawSubParts) {
    sub.localPosition = {
      x: sub.worldPosition.x - anchorOffset.x,
      y: sub.worldPosition.y - anchorOffset.y,
    };
    sub.estimatedRect = makeRect(
      sub.worldRect.xMin - anchorOffset.x,
      sub.worldRect.yMin - anchorOffset.y,
      sub.worldRect.width,
      sub.worldRect.height
    );
  }

  const localBounds = makeRect(
    worldBounds.xMin - anchorOffset.x,
    worldBounds.yMin - anchorOffset.y,
    worldBounds.width,
    worldBounds.height
  );

  const safePartId = options.partId.trim() || 'composite_part';
  let runtimePartName = `cp_${safePartId}`;
  try {
    runtimePartName = toRuntimePartName(safePartId);
  } catch {
    runtimePartName = 'cp_composite_part';
  }

  const isSingleConnectedAssembly = componentCount === 1;
  const validationWarning =
    options.requireSingleConnectedComponent && !isSingleConnectedAssembly
      ? `Blueprint for '${safePartId}' has ${componentCount} disconnected part islands. Connect all parts or set RequireSingleConnectedComponent = false.`
      : null;

  const effectiveComOffset: Vector2 =
    options.propertyOverrides.enabled && options.propertyOverrides.centerOfMassEnabled
      ? { x: options.propertyOverrides.centerOfMassX, y: options.propertyOverrides.centerOfMassY }
      : {
          x: worldCenterOfMass.x - anchorOffset.x,
          y: worldCenterOfMass.y - anchorOffset.y,
        };

  const definition: CompositePartDefinition = {
    partId: safePartId,
    runtimePartName,
    ownerModId: options.ownerModId.trim() || 'CompositeParts',
    displayName: options.displayName.trim() || safePartId,
    description: options.description ?? '',
    category: options.category.trim() || 'Composite',
    anchorMode: options.anchorMode,
    forwardSubPartUseEvents: options.cosmeticOnly ? false : options.forwardSubPartUseEvents,
    stageable: options.stageable,
    allowOverlapWithoutClippingCheat: options.allowOverlapWithoutClippingCheat,
    connectSurfacesOnOverlap: options.connectSurfacesOnOverlap,
    cosmeticOnly: options.cosmeticOnly,
    blockedModules: options.cosmeticOnly
      ? options.blockedModules
      : [...options.blockedModules],
    propertyOverrides: { ...options.propertyOverrides },
    animations: options.animations.map((a) => ({
      ...a,
      extendOffset: { ...a.extendOffset },
      fromScale: { ...a.fromScale },
      toScale: { ...a.toScale },
    })),
    totalMass: options.massOverride > 0 ? options.massOverride : computedMass,
    computedMass,
    centerOfMassOffset: effectiveComOffset,
    worldCenterOfMass,
    anchorOffset,
    localBounds,
    worldBounds,
    connectedComponentCount: componentCount,
    isSingleConnectedAssembly,
    rawBlueprintJson: blueprintJson,
    subParts: rawSubParts,
    joints: edges,
    explicitJointCount,
    inferredJointCount,
    customMetadata: { ...options.customMetadata },
  };

  return { definition, error: null, validationWarning };
}

export function shouldAllowOverlapWithoutCheat(
  settings: CompositePartsSettingsData,
  partAIsComposite: boolean,
  partAAllows: boolean,
  partBIsComposite: boolean,
  partBAllows: boolean
): boolean {
  if (!settings.AllowOverlapWithoutClippingCheat) return false;
  if (settings.OverlapScope === CompositeOverlapScope.AllParts) return true;
  return (partAIsComposite && partAAllows) || (partBIsComposite && partBAllows);
}

export function shouldConnectSurfacesOnOverlap(
  settings: CompositePartsSettingsData,
  partAIsComposite: boolean,
  partAConnects: boolean,
  partBIsComposite: boolean,
  partBConnects: boolean
): boolean {
  if (!settings.AllowOverlapWithoutClippingCheat || !settings.ConnectSurfacesOnOverlap) return false;
  if (settings.OverlapScope === CompositeOverlapScope.AllParts) return true;
  return (partAIsComposite && partAConnects) || (partBIsComposite && partBConnects);
}
