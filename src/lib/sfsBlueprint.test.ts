import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileBlueprintToComposite,
  generateCompositeManifestJson,
  generateDependentModSnippet,
  parseSfsBlueprint,
  toRuntimePartName,
  type CompositePartConfig,
} from './sfsBlueprint';

const baseConfig: CompositePartConfig = {
  partId: 'orbital_science_pod',
  displayName: 'Orbital Science Pod',
  description: 'Science experiment pod',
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
};

test('toRuntimePartName prefixes cp_ cleanly', () => {
  assert.equal(toRuntimePartName('science_pod'), 'cp_science_pod');
  assert.equal(toRuntimePartName('cp_already'), 'cp_already');
});

test('parseSfsBlueprint validates non-empty parts array', () => {
  assert.throws(() => parseSfsBlueprint('{"parts": []}'));
  const bp = parseSfsBlueprint(
    JSON.stringify({
      center: 10,
      parts: [{ n: 'Probe', p: { x: 10, y: 20 }, o: { x: 1, y: 1, z: 0 } }],
    })
  );
  assert.equal(bp.parts.length, 1);
  assert.equal(bp.center, 10);
});

test('compileBlueprintToComposite detects connected assembly via joints and overlap', () => {
  const bp = parseSfsBlueprint(
    JSON.stringify({
      parts: [
        { n: 'Probe', p: { x: 10, y: 21 }, o: { x: 1, y: 1, z: 0 }, N: { width_original: 1, height: 0.75 } },
        { n: 'Fuel Tank', p: { x: 10, y: 20.1 }, o: { x: 1, y: 1, z: 0 }, N: { width_original: 1, height: 1 } },
        { n: 'Solar Panel', p: { x: 9.4, y: 20.1 }, o: { x: -0.7, y: 0.7, z: 90 }, N: { width_original: 0.4, height: 1.2 } },
      ],
      joints: [{ a: 0, b: 1 }],
    })
  );

  const compiled = compileBlueprintToComposite(bp, baseConfig);
  assert.equal(compiled.connectedComponentCount, 1);
  assert.equal(compiled.isSingleConnectedAssembly, true);
  assert.equal(compiled.subParts.length, 3);
  assert.ok(compiled.joints.some((e) => e.inferredFromOverlap));
});

test('compileBlueprintToComposite detects disconnected islands when parts are separated', () => {
  const bp = parseSfsBlueprint(
    JSON.stringify({
      parts: [
        { n: 'Probe', p: { x: 10, y: 20 }, o: { x: 1, y: 1, z: 0 } },
        { n: 'Fuel Tank', p: { x: 18, y: 20 }, o: { x: 1, y: 1, z: 0 } },
      ],
      joints: [],
    })
  );

  const compiled = compileBlueprintToComposite(bp, baseConfig);
  assert.equal(compiled.connectedComponentCount, 2);
  assert.equal(compiled.isSingleConnectedAssembly, false);
});

test('anchorMode bottomCenter places minY at zero', () => {
  const bp = parseSfsBlueprint(
    JSON.stringify({
      parts: [
        { n: 'Fuel Tank', p: { x: 10, y: 20 }, o: { x: 1, y: 1, z: 0 }, N: { width_original: 1, height: 2 } },
      ],
    })
  );

  const compiled = compileBlueprintToComposite(bp, { ...baseConfig, anchorMode: 'bottomCenter' });
  assert.equal(compiled.bounds.minY, 0);
  assert.equal(compiled.bounds.maxY, 2);
});

test('generateDependentModSnippet and manifest include configured IDs', () => {
  const bp = parseSfsBlueprint(
    JSON.stringify({
      parts: [{ n: 'Probe', p: { x: 10, y: 20 }, o: { x: 1, y: 1, z: 0 } }],
    })
  );
  const compiled = compileBlueprintToComposite(bp, baseConfig);
  const snippet = generateDependentModSnippet(compiled, baseConfig);
  const manifest = generateCompositeManifestJson(baseConfig);

  assert.match(snippet, /CompositePartsAPI\.RegisterFromBlueprintFile/);
  assert.doesNotMatch(snippet, /CompositePartsAPI\.ConfigureOverlapBehavior/);
  assert.match(snippet, /AllowOverlapWithoutClippingCheat = true/);
  assert.match(snippet, /ConnectSurfacesOnOverlap = true/);
  assert.match(snippet, /orbital_science_pod/);
  assert.match(manifest, /"PartId": "orbital_science_pod"/);
  assert.match(manifest, /"AllowOverlapWithoutClippingCheat": true/);
  assert.match(manifest, /"ConnectSurfacesOnOverlap": true/);
});
