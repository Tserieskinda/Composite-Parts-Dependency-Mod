import type { CompositePartConfig } from './sfsBlueprint';

export interface BlueprintPreset {
  id: string;
  label: string;
  useCase: string;
  blueprintJson: string;
  defaultConfig: CompositePartConfig;
}

export const BLUEPRINT_PRESETS: BlueprintPreset[] = [
  {
    id: 'orbital_science_pod',
    label: 'Orbital Science Pod',
    useCase: 'Career Mode · Magnetometer + Solar Probe',
    blueprintJson: JSON.stringify(
      {
        center: 10.0,
        parts: [
          {
            n: 'Probe',
            p: { x: 10.0, y: 24.0 },
            o: { x: 1.0, y: 1.0, z: 0.0 },
            t: '-Infinity',
            N: { width_original: 1.0, height: 0.75 },
            T: { color_tex: 'Array', shape_tex: 'Default' },
          },
          {
            n: 'Fuel Tank',
            p: { x: 10.0, y: 23.125 },
            o: { x: 1.0, y: 1.0, z: 0.0 },
            t: '-Infinity',
            N: { width_original: 1.0, width_a: 1.0, width_b: 1.0, height: 1.0, fuel_percent: 0.4 },
            T: { color_tex: 'Metal', shape_tex: 'Default' },
          },
          {
            n: 'Solar Panel',
            p: { x: 9.35, y: 23.15 },
            o: { x: -0.7, y: 0.7, z: 90.0 },
            t: '-Infinity',
            N: { width_original: 0.4, height: 1.2 },
            T: { color_tex: 'Array', shape_tex: 'Default' },
          },
          {
            n: 'Solar Panel',
            p: { x: 10.65, y: 23.15 },
            o: { x: 0.7, y: 0.7, z: -90.0 },
            t: '-Infinity',
            N: { width_original: 0.4, height: 1.2 },
            T: { color_tex: 'Array', shape_tex: 'Default' },
          },
          {
            n: 'Strut',
            p: { x: 10.0, y: 24.75 },
            o: { x: 0.35, y: 0.85, z: 0.0 },
            t: '-Infinity',
            N: { width_original: 0.4, height: 0.9 },
            T: { color_tex: 'Color_Orange', shape_tex: 'Default' },
          },
          {
            n: 'Parachute',
            p: { x: 10.0, y: 25.35 },
            o: { x: 0.65, y: 0.65, z: 180.0 },
            t: '-Infinity',
            N: { width_original: 0.6, height: 0.45 },
            T: { color_tex: 'Color_White', shape_tex: 'Default' },
          },
          {
            n: 'Docking Port',
            p: { x: 10.0, y: 22.45 },
            o: { x: 0.85, y: 0.85, z: 180.0 },
            t: '-Infinity',
            N: { width_original: 0.8, height: 0.35 },
            T: { color_tex: 'Metal', shape_tex: 'Default' },
          },
        ],
        stages: [],
        joints: [
          { a: 0, b: 1 },
          { a: 1, b: 2 },
          { a: 1, b: 3 },
          { a: 0, b: 4 },
          { a: 4, b: 5 },
          { a: 1, b: 6 },
        ],
        rotation: 0.0,
        offset: { x: 0.0, y: 0.0 },
      },
      null,
      2
    ),
    defaultConfig: {
      partId: 'orbital_science_pod',
      displayName: 'Orbital Science Pod',
      description: 'Merged BP-edited probe, magnetometer mast, and dual solar collectors for Career science.',
      category: 'Science',
      ownerModId: 'CareerScienceExample',
      anchorMode: 'centroid',
      requireSingleConnected: true,
      massOverride: null,
      scienceYield: 25,
      allowOverlapWithoutClipping: true,
      connectSurfacesOnOverlap: true,
      overlapScope: 'compositePartsOnly',
      hooks: {
        onPartActivated: true,
        onOrbitReached: true,
        onScienceCollected: true,
        forwardSubPartUseEvents: true,
      },
    },
  },
  {
    id: 'atmo_telemetry_capsule',
    label: 'Atmospheric Sensor Array',
    useCase: 'Reentry Probe · Heat Shield + Barometer Mast',
    blueprintJson: JSON.stringify(
      {
        center: 10.0,
        parts: [
          {
            n: 'Heat Shield',
            p: { x: 10.0, y: 22.0 },
            o: { x: 1.0, y: 1.0, z: 0.0 },
            N: { width_original: 1.8, height: 0.35 },
            T: { color_tex: 'Metal', shape_tex: 'Default' },
          },
          {
            n: 'Capsule',
            p: { x: 10.0, y: 22.65 },
            o: { x: 0.85, y: 0.85, z: 0.0 },
            N: { width_original: 1.4, height: 0.9 },
            T: { color_tex: 'Color_White', shape_tex: 'Default' },
          },
          {
            n: 'RCS',
            p: { x: 9.3, y: 22.65 },
            o: { x: -0.6, y: 0.6, z: 0.0 },
            N: { width_original: 0.35, height: 0.35 },
            T: { color_tex: 'Metal', shape_tex: 'Default' },
          },
          {
            n: 'RCS',
            p: { x: 10.7, y: 22.65 },
            o: { x: 0.6, y: 0.6, z: 0.0 },
            N: { width_original: 0.35, height: 0.35 },
            T: { color_tex: 'Metal', shape_tex: 'Default' },
          },
          {
            n: 'Parachute',
            p: { x: 10.0, y: 23.3 },
            o: { x: 0.8, y: 0.8, z: 0.0 },
            N: { width_original: 0.8, height: 0.45 },
            T: { color_tex: 'Color_Orange', shape_tex: 'Default' },
          },
        ],
        stages: [],
        joints: [
          { a: 0, b: 1 },
          { a: 1, b: 2 },
          { a: 1, b: 3 },
          { a: 1, b: 4 },
        ],
      },
      null,
      2
    ),
    defaultConfig: {
      partId: 'atmo_telemetry_capsule',
      displayName: 'Atmospheric Sensor Array',
      description: 'Shielded reentry telemetry package merging heat shield, RCS thrusters, and drogue chute.',
      category: 'Science',
      ownerModId: 'CareerScienceExample',
      anchorMode: 'bottomCenter',
      requireSingleConnected: true,
      massOverride: null,
      scienceYield: 40,
      allowOverlapWithoutClipping: true,
      connectSurfacesOnOverlap: true,
      overlapScope: 'compositePartsOnly',
      hooks: {
        onPartActivated: true,
        onOrbitReached: false,
        onScienceCollected: true,
        forwardSubPartUseEvents: true,
      },
    },
  },
  {
    id: 'colony_rtg_core',
    label: 'Colony RTG Power Core',
    useCase: 'Base Utility · Clipped Structural Mast + Battery Stack',
    blueprintJson: JSON.stringify(
      {
        center: 10.0,
        parts: [
          {
            n: 'Docking Port',
            p: { x: 10.0, y: 21.8 },
            o: { x: 1.0, y: 1.0, z: 0.0 },
            N: { width_original: 1.2, height: 0.35 },
            T: { color_tex: 'Metal', shape_tex: 'Default' },
          },
          {
            n: 'Fuel Tank',
            p: { x: 10.0, y: 22.5 },
            o: { x: 1.0, y: 1.0, z: 0.0 },
            N: { width_original: 1.2, width_a: 1.2, width_b: 1.2, height: 1.0, fuel_percent: 0.0 },
            T: { color_tex: 'Pattern_Squares', shape_tex: 'Default' },
          },
          {
            n: 'Strut',
            p: { x: 9.45, y: 22.5 },
            o: { x: 0.6, y: 0.85, z: 25.0 },
            N: { width_original: 0.35, height: 1.1 },
            T: { color_tex: 'Color_Orange', shape_tex: 'Default' },
          },
          {
            n: 'Strut',
            p: { x: 10.55, y: 22.5 },
            o: { x: 0.6, y: 0.85, z: -25.0 },
            N: { width_original: 0.35, height: 1.1 },
            T: { color_tex: 'Color_Orange', shape_tex: 'Default' },
          },
          {
            n: 'Landing Leg',
            p: { x: 9.2, y: 21.9 },
            o: { x: -0.75, y: 0.75, z: 0.0 },
            N: { width_original: 0.5, height: 0.9 },
            T: { color_tex: 'Metal', shape_tex: 'Default' },
          },
          {
            n: 'Landing Leg',
            p: { x: 10.8, y: 21.9 },
            o: { x: 0.75, y: 0.75, z: 0.0 },
            N: { width_original: 0.5, height: 0.9 },
            T: { color_tex: 'Metal', shape_tex: 'Default' },
          },
        ],
        stages: [],
        joints: [
          { a: 0, b: 1 },
          { a: 1, b: 2 },
          { a: 1, b: 3 },
          { a: 0, b: 4 },
          { a: 0, b: 5 },
        ],
      },
      null,
      2
    ),
    defaultConfig: {
      partId: 'colony_rtg_core',
      displayName: 'Colony RTG Power Core',
      description: 'Single-part surface power generator with integrated radiators and deployment legs.',
      category: 'Utility',
      ownerModId: 'ColonyExpansion',
      anchorMode: 'rootPart',
      requireSingleConnected: true,
      massOverride: 1.45,
      scienceYield: 0,
      allowOverlapWithoutClipping: true,
      connectSurfacesOnOverlap: true,
      overlapScope: 'compositePartsOnly',
      hooks: {
        onPartActivated: true,
        onOrbitReached: false,
        onScienceCollected: false,
        forwardSubPartUseEvents: true,
      },
    },
  },
];
