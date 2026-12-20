export enum CompositeAnchorMode {
  Centroid = 'Centroid',
  BottomCenter = 'BottomCenter',
  RootPart = 'RootPart',
}

export enum CompositeOverlapScope {
  AllParts = 0,
  CompositePartsOnly = 1,
}

export interface Vector2 {
  x: number;
  y: number;
}

export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export interface Rect {
  xMin: number;
  yMin: number;
  width: number;
  height: number;
  xMax: number;
  yMax: number;
  centerX: number;
  centerY: number;
}

export interface CompositeBurnData {
  angle: number;
  intensity: number;
  x: number;
  top: string;
  bottom: string;
}

export interface CompositeSubPart {
  index: number;
  partName: string;
  localPosition: Vector2;
  worldPosition: Vector2;
  orientation: Vector3; // x = scaleX, y = scaleY, z = rotationDeg
  numberVariables: Record<string, number>;
  toggleVariables: Record<string, boolean>;
  textVariables: Record<string, string>;
  burns: CompositeBurnData | null;
  estimatedRect: Rect;
  worldRect: Rect;
  estimatedMass: number;
  componentId: number;
  rawWidth: number;
  rawHeight: number;
}

export interface CompositeJointEdge {
  partIndexA: number;
  partIndexB: number;
  inferredFromOverlap: boolean;
}

export type CompositeFeatureModule =
  | 'ParachuteModule'
  | 'ResourceModule'
  | 'EngineModule'
  | 'SolarPanelModule'
  | 'DockingPortModule'
  | 'SeparatorModule'
  | 'BoosterModule'
  | 'HeatShieldModule'
  | 'RcsModule'
  | 'LandingLegModule'
  | 'ControlModule'
  | 'WheelModule';

export const ALL_FEATURE_MODULES: Array<{ id: CompositeFeatureModule; label: string; desc: string }> = [
  { id: 'ParachuteModule', label: 'Parachutes', desc: 'Blocks chute deployment & canopy drag' },
  { id: 'ResourceModule', label: 'Fuel / Resources', desc: 'Removes fuel tanks & propellant flow' },
  { id: 'EngineModule', label: 'Engines', desc: 'Blocks thrust, ignition & exhaust plumes' },
  { id: 'SolarPanelModule', label: 'Solar Panels', desc: 'Disables vanilla panel deploy & power' },
  { id: 'DockingPortModule', label: 'Docking Ports', desc: 'Blocks magnetic docking & undocking' },
  { id: 'SeparatorModule', label: 'Separators', desc: 'Prevents decoupling / stage split' },
  { id: 'BoosterModule', label: 'Solid Boosters', desc: 'Blocks SRB ignition' },
  { id: 'HeatShieldModule', label: 'Heat Shield', desc: 'Disables ablation / shield physics' },
  { id: 'RcsModule', label: 'RCS Thrusters', desc: 'Disables attitude thruster firing' },
  { id: 'LandingLegModule', label: 'Landing Legs', desc: 'Disables built-in leg actuators' },
  { id: 'ControlModule', label: 'Probe Control', desc: 'Removes torque & SAS authority' },
  { id: 'WheelModule', label: 'Rover Wheels', desc: 'Disables motor drive & steering' },
];

export type AnimationType = 'Extend' | 'Grow' | 'Rotate' | 'Pulse';
export type AnimationTrigger = 'ManualToggle' | 'OnUse' | 'OnStage' | 'Loop';
export type AnimationEasing = 'Linear' | 'EaseInOut' | 'EaseOutCubic' | 'EaseOutBack';

export interface CompositeAnimationSpec {
  id: string;
  label: string;
  targetSubPartIndex: number; // -1 = all sub-parts
  type: AnimationType;
  trigger: AnimationTrigger;
  durationSeconds: number;
  easing: AnimationEasing;
  reverseOnSecondClick: boolean;
  startDeployed: boolean;
  extendOffset: Vector2; // meters in local space
  fromScale: Vector2; // multiplier for Grow
  toScale: Vector2; // multiplier for Grow
  rotateDegrees: number; // delta angle for Rotate
  pulseAmplitude: number; // scale oscillation for Pulse
}

export interface CompositePropertyOverrides {
  enabled: boolean;
  centerOfMassEnabled: boolean;
  centerOfMassX: number;
  centerOfMassY: number;
  heatTolerance: number; // e.g., 1200 °C
  dragMultiplier: number; // e.g., 1.0
  impactTolerance: number; // m/s
  fuelCapacity: number; // 0 = no fuel
  maxTorque: number; // kNm
  electricCapacity: number; // custom optional resource
}

export interface CompositePartOptions {
  ownerModId: string;
  partId: string;
  displayName: string;
  description: string;
  category: string;
  blueprintFile: string;
  anchorMode: CompositeAnchorMode;
  requireSingleConnectedComponent: boolean;
  forwardSubPartUseEvents: boolean;
  stageable: boolean;
  massOverride: number;
  allowOverlapWithoutClippingCheat: boolean;
  connectSurfacesOnOverlap: boolean;
  cosmeticOnly: boolean;
  blockedModules: CompositeFeatureModule[];
  propertyOverrides: CompositePropertyOverrides;
  animations: CompositeAnimationSpec[];
  customMetadata: Record<string, string>;
}

export interface CompositePartDefinition {
  partId: string;
  runtimePartName: string;
  ownerModId: string;
  displayName: string;
  description: string;
  category: string;
  anchorMode: CompositeAnchorMode;
  forwardSubPartUseEvents: boolean;
  stageable: boolean;
  allowOverlapWithoutClippingCheat: boolean;
  connectSurfacesOnOverlap: boolean;
  cosmeticOnly: boolean;
  blockedModules: CompositeFeatureModule[];
  propertyOverrides: CompositePropertyOverrides;
  animations: CompositeAnimationSpec[];
  totalMass: number;
  computedMass: number;
  centerOfMassOffset: Vector2;
  worldCenterOfMass: Vector2;
  anchorOffset: Vector2;
  localBounds: Rect;
  worldBounds: Rect;
  connectedComponentCount: number;
  isSingleConnectedAssembly: boolean;
  rawBlueprintJson: string;
  subParts: CompositeSubPart[];
  joints: CompositeJointEdge[];
  explicitJointCount: number;
  inferredJointCount: number;
  customMetadata: Record<string, string>;
}

export interface CompositePartsSettingsData {
  ConfigVersion: number;
  AllowOverlapWithoutClippingCheat: boolean;
  OverlapScope: CompositeOverlapScope;
  ConnectSurfacesOnOverlap: boolean;
  PreservePartClippingCheatFlag: boolean;
}

export interface RawBlueprintPart {
  n?: string;
  p?: { x?: number; y?: number };
  o?: { x?: number; y?: number; z?: number };
  t?: string;
  N?: Record<string, number | string>;
  B?: Record<string, boolean | string>;
  T?: Record<string, string>;
  burns?: {
    angle?: number;
    intensity?: number;
    x?: number;
    top?: string;
    bottom?: string;
  };
}

export interface RawBlueprintJson {
  center?: number;
  parts: RawBlueprintPart[];
  stages?: unknown[];
  joints?: Array<{ a: number; b: number }>;
  rotation?: number;
  offset?: { x: number; y: number };
}

export interface ActivationLogEntry {
  id: string;
  timestamp: string;
  actionId: string;
  fromStaging: boolean;
  altitudeMeters: number;
  reward: number;
  totalScience: number;
  hitPartName: string | null;
  message: string;
}
