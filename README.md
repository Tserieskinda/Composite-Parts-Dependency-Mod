# CompositeParts — Spaceflight Simulator (SFS) Modder's Guide & SDK

**CompositeParts** is a Spaceflight Simulator (SFS) ModLoader dependency mod that compiles connected, BP-edited multi-part blueprints (`Blueprint.txt` / `.bp` JSON) into **single atomic custom parts** at runtime.

Instead of building and maintaining Unity AssetBundles (`.pack` files) for every custom experiment, probe, lander module, or structural assembly, modders can design assemblies directly in SFS (or BP-edit them), and let `CompositeParts` weld the sub-parts into one reusable `Part` (`cp_<partId>`) with preserved dimensions, scales, rotations, skins, colors, burn marks, mass, center of mass, staging, career unlocks, and activation events.

---

## Table of Contents

1. [Features & How It Works](#features--how-it-works)
2. [Installation & Compiling in JetBrains Rider](#installation--compiling-in-jetbrains-rider)
3. [Method 1: Codeless Blueprint Packs (`Definitions/*.composite.json`)](#method-1-codeless-blueprint-packs-definitionscompositejson)
4. [Method 2: Using `CompositeParts` in a Dependent C# Mod](#method-2-using-compositeparts-in-a-dependent-c-mod)
5. [Custom Blueprints & BP-Editing Reference](#custom-blueprints--bp-editing-reference)
6. [Manipulating Parts & Sub-Parts Programmatically](#manipulating-parts--sub-parts-programmatically)
7. [Events, Staging, Sub-Part Relays & Career Unlocks](#events-staging-sub-part-relays--career-unlocks)
8. [Overlap & Surface Connection Without Part Clipping Cheat](#overlap--surface-connection-without-part-clipping-cheat)
9. [Complete Dependent Mod Example](#complete-dependent-mod-example)
10. [API Quick Reference](#api-quick-reference)
11. [Troubleshooting](#troubleshooting)

---

## Features & How It Works

When you register a blueprint with `CompositeParts`, the mod performs the following pipeline automatically:

1. **Blueprint Parsing (`BlueprintCompiler`)**: Reads SFS `parts[]` (positions `p`, scale/rotation `o`, numeric variables `N`, bool toggles `B`, string variables `T`, and `burns`) and explicit `joints[]`.
2. **Connectivity Analysis**: Builds an undirected graph from explicit `joints[]` **plus** geometric bounding-box proximity (within `0.08 m` tolerance) so BP-edited/clipped parts are recognized as a connected assembly.
3. **Anchor Normalization**: Re-centers all sub-part coordinates around your chosen `CompositeAnchorMode` (`Centroid`, `BottomCenter`, or `RootPart`) and computes aggregate mass & Center of Mass (`CenterOfMassOffset`).
4. **Runtime Welding (`CompositePartFactory` & `CompositePartController`)**:
   - Instantiates each sub-part under a single synthetic root `Part` (`cp_<partId>`).
   - Strips `AdaptModule` / `AdaptTriggerModule` from welded children so they do not resize or snap away from your BP-edited proportions.
   - Applies `N` / `B` / `T` variables (`save = true`), orientation, `MathModule`, `SkinModule`, color/tint modules, procedural meshes (`GenerateMesh`), and `BurnMark` data.
   - Preserves child `onPartUsed` callbacks via `CompositeSubPartRelay`, retargets `MovingMassModule.part` to the composite root, removes child `OwnModule` DLC locks, and removes duplicate child `Part` components so SFS physics/joints treat the entire assembly as **1 part**.
5. **VAB & Flight Integration (`CompositeModPatches` & `OverlapClipPatches`)**:
   - Registers the part in `Base.partsLoader.parts` and `Base.partsLoader.partVariants`, creating or matching its `PickCategory` in the VAB parts grid.
   - Hooks `Rocket.UseParts`, `StagingDrawer.CanStagePart`, `CareerState.HasPart`, and `RocketManager.SpawnBlueprint` (so saved rockets and blueprints reload cleanly).

---

## Installation & Compiling in JetBrains Rider

### Player / Runtime Installation

1. Drop `CompositeParts.dll` into `Spaceflight Simulator Game/Mods/`.
2. Launch SFS once so ModLoader initializes `CompositeParts` and generates:
   - `Mods/CompositeParts/settings.json`
   - `Mods/CompositeParts/Definitions/` (optional folder for codeless blueprint manifests)

### Compiling from Source (`.NET Framework 4.8` / `C# 7.3`)

1. **Install .NET Framework 4.8 Targeting Pack**
   - **Windows**: Visual Studio Build Tools or JetBrains Rider `.NET Framework 4.8 Developer Pack`.
   - **Linux / macOS**: `mono` / `.NET SDK` with `Microsoft.NETFramework.ReferenceAssemblies.net48` or Mono BCL.
2. **Copy SFS Managed Assemblies into `Dependencies/`**
   Copy these DLLs from `Spaceflight Simulator Game/Spaceflight Simulator_Data/Managed/` into `sfs-mod-project/Dependencies/`:
   - `0Harmony.dll`
   - `Assembly-CSharp.dll`
   - `Newtonsoft.Json.dll`
   - `UnityEngine.dll`
   - `UnityEngine.CoreModule.dll`
   - `UnityEngine.Physics2DModule.dll`
   - `UnityEngine.UI.dll`
   - `UnityEngine.UIModule.dll`
3. **Configure `CompositeParts/env.props` (Optional Auto-Deploy)**
   Copy `CompositeParts/env.props.example` to `CompositeParts/env.props` and point `<ModsFolder>` to your SFS `Mods` directory:
   ```xml
   <?xml version="1.0" encoding="utf-8"?>
   <Project xmlns="http://schemas.microsoft.com/developer/msbuild/2003">
     <PropertyGroup>
       <ModsFolder>C:\Program Files (x86)\Steam\steamapps\common\Spaceflight Simulator\Spaceflight Simulator Game\Mods</ModsFolder>
       <DllName>bin\Release\CompositeParts.dll</DllName>
     </PropertyGroup>
   </Project>
   ```
4. **Build in JetBrains Rider**
   Open `CompositeParts.sln`, select **Release | Any CPU**, and build (`Ctrl+Shift+B` / `Cmd+Shift+B`). `CompositeParts.dll` is built to `CompositeParts/bin/Release/CompositeParts.dll` and copied automatically to `<ModsFolder>` if configured.

---

## Method 1: Codeless Blueprint Packs (`Definitions/*.composite.json`)

If you just want to turn saved/BP-edited blueprints into single VAB parts **without writing any C#**, drop a `.bp` file (any valid SFS `Blueprint.txt` JSON) and a `*.composite.json` manifest into:

```text
Spaceflight Simulator Game/
└── Mods/
    └── CompositeParts/
        └── Definitions/
            └── MyCustomPack/
                ├── orbital_science_pod.bp
                └── orbital_science_pod.composite.json
```

`CompositePartsMod.Load()` recursively scans `Mods/CompositeParts/Definitions/` for all `*.composite.json` files.

### Example `orbital_science_pod.composite.json`

```json
{
  "OwnerModId": "MyPartPack",
  "PartId": "orbital_science_pod",
  "DisplayName": "Orbital Science Pod",
  "Description": "Merged magnetometer and spectrometer experiment assembly.",
  "Category": "Science",
  "BlueprintFile": "orbital_science_pod.bp",
  "AnchorMode": "Centroid",
  "RequireSingleConnectedComponent": true,
  "ForwardSubPartUseEvents": true,
  "Stageable": true,
  "MassOverride": -1,
  "AllowOverlapWithoutClippingCheat": true,
  "ConnectSurfacesOnOverlap": true,
  "CustomMetadata": {
    "author": "YourName",
    "tier": "orbital"
  }
}
```

### Manifest Fields Reference

| Field | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `OwnerModId` | `string` | `"CompositeParts"` | Identifier of the pack or mod owning the part. |
| `PartId` | `string` | *(required)* | Unique ID. Registered in SFS as `cp_<PartId>`. |
| `DisplayName` | `string` | `PartId` | Name displayed in the VAB parts grid. |
| `Description` | `string` | `""` | Tooltip / description shown in the VAB. |
| `Category` | `string` | `"Composite"` | Matches an existing SFS `PickCategory` (case-insensitive) or creates a new custom tab. |
| `BlueprintFile` | `string` | *(required)* | Path to `.bp` / `Blueprint.txt` (relative to the `.composite.json` file or absolute). |
| `AnchorMode` | `string` | `"Centroid"` | `"Centroid"`, `"BottomCenter"`, or `"RootPart"`. |
| `RequireSingleConnectedComponent` | `bool` | `true` | Fails if the blueprint has disconnected islands. |
| `ForwardSubPartUseEvents` | `bool` | `true` | Invokes welded sub-parts' original `onPartUsed` listeners when clicked/staged. |
| `Stageable` | `bool` | `true` | Allows adding the composite part to SFS rocket stages. |
| `MassOverride` | `float` | `-1` | Set `> 0` to force exact mass (in tonnes); `-1` sums estimated sub-part masses. |
| `AllowOverlapWithoutClippingCheat` | `bool` | `true` | Keeps this composite part full-color when overlapping in VAB without clipping cheat. |
| `ConnectSurfacesOnOverlap` | `bool` | `true` | Enables surface/joint attachments on overlapping areas. |
| `CosmeticOnly` | `bool` | `true` | **Visual-shell mode:** strips all gameplay modules from sub-parts so BP edits affect only looks/textures. |
| `BlockedModules` | `string[]` | `[]` | Specific SFS module names to strip (e.g., `"ParachuteModule"`, `"ResourceModule"`, `"EngineModule"`). |
| `PropertyOverrides` | `object` | `null` | Overrides resultant part stats (`HeatTolerance`, `DragMultiplier`, `ImpactTolerance`, `FuelCapacity`, `MaxTorque`, `ElectricCapacity`, `CenterOfMassOverride`). |
| `Animations` | `object[]` | `[]` | Simple configurable sub-part animations (`Extend`, `Grow`, `Rotate`, `Pulse`). |
| `CustomMetadata` | `object` | `{}` | Arbitrary key/value strings stored on `CompositePartDefinition.CustomMetadata`. |

### Cosmetic-Only Mode, Feature Blocking & Property Overrides

By default in older versions of `CompositeParts`, child SFS modules (like `ParachuteModule` or `ResourceModule`) stayed attached to welded sub-parts. With **Cosmetic-Only Mode** and `BlockedModules`, blueprints define **only the visual look and textures** while every gameplay feature and physical property of the resultant part is fully customizable:

```json
{
  "CosmeticOnly": true,
  "ForwardSubPartUseEvents": false,
  "MassOverride": 0.45,
  "BlockedModules": [
    "ParachuteModule",
    "ResourceModule",
    "EngineModule",
    "SolarPanelModule",
    "DockingPortModule",
    "SeparatorModule"
  ],
  "PropertyOverrides": {
    "CenterOfMassOverride": { "x": 0.0, "y": -0.05 },
    "HeatTolerance": 1400,
    "DragMultiplier": 0.6,
    "ImpactTolerance": 14,
    "FuelCapacity": 0,
    "MaxTorque": 0,
    "ElectricCapacity": 0
  }
}
```

- Set `"CosmeticOnly": true` to strip all 12 standard gameplay modules automatically (parachutes cannot deploy, tanks hold zero fuel, engines cannot fire, docking ports cannot dock).
- Or keep `"CosmeticOnly": false` and list only specific modules inside `BlockedModules` for hybrid parts.
- Use `MassOverride` (in tonnes) and `PropertyOverrides` to set exact stats independent of the underlying blueprint parts.

### Configurable Animations (`Extend`, `Grow`, `Rotate`, `Pulse`)

Attach lightweight, declarative animations to any welded sub-part (`TargetSubPartIndex`, or `-1` for all sub-parts) without creating Unity AnimationClips:

```json
"Animations": [
  {
    "Id": "left_panel_extend",
    "TargetSubPartIndex": 2,
    "Type": "Extend",
    "Trigger": "OnUse",
    "DurationSeconds": 1.4,
    "Easing": "EaseOutCubic",
    "ReverseOnSecondClick": true,
    "StartDeployed": false,
    "ExtendOffset": { "x": -0.95, "y": 0.0 }
  },
  {
    "Id": "inflatable_dome_grow",
    "TargetSubPartIndex": 5,
    "Type": "Grow",
    "Trigger": "OnStage",
    "DurationSeconds": 1.8,
    "Easing": "EaseOutBack",
    "ReverseOnSecondClick": true,
    "StartDeployed": false,
    "FromScale": { "x": 1.0, "y": 0.6 },
    "ToScale": { "x": 2.1, "y": 2.1 }
  }
]
```

| Animation `Type` | Purpose | Key Parameters |
| :--- | :--- | :--- |
| `Extend` | Slides panels, booms, or telescoping masts | `ExtendOffset` (`x`, `y` in meters) |
| `Grow` | Scales inflatables, habitats, or expandable shrouds | `FromScale`, `ToScale` (`x`, `y` multipliers) |
| `Rotate` | Swings deployable arms, dishes, or flaps | `RotateDegrees` |
| `Pulse` | Looping oscillation for beacons/scanners | `PulseAmplitude` |

Supported `Trigger` values: `"ManualToggle"`, `"OnUse"`, `"OnStage"`, `"Loop"`.
Supported `Easing` values: `"Linear"`, `"EaseInOut"`, `"EaseOutCubic"`, `"EaseOutBack"`.

Trigger animations programmatically from any dependent C# mod:

```csharp
ctx.RootPart.GetComponent<CompositeParts.Core.CompositeAnimator>()?.Trigger(
    CompositeAnimationTrigger.OnUse
);
```

The ready-to-compile `CompositeFeatureFilter` and `CompositeAnimator` C# runtime implementation can be exported directly from the **Export → Blocker+Animator.cs** tab in **CompositeParts Blueprint Studio** and compiled with MSBuild / Rider against `.NET Framework 4.8` and the SFS `Dependencies` DLLs.

---

## Method 2: Using `CompositeParts` in a Dependent C# Mod

### 1. Project Setup (`.csproj`)

Reference `CompositeParts.dll` (or `CompositeParts.csproj`) with **`<Private>False</Private>`** so you do not bundle a duplicate copy of the dependency inside your mod output:

```xml
<ItemGroup>
  <Reference Include="CompositeParts">
    <HintPath>..\Dependencies\CompositeParts.dll</HintPath>
    <Private>False</Private>
  </Reference>
  <Reference Include="Assembly-CSharp">
    <HintPath>..\Dependencies\Assembly-CSharp.dll</HintPath>
    <Private>False</Private>
  </Reference>
  <Reference Include="UnityEngine">
    <HintPath>..\Dependencies\UnityEngine.dll</HintPath>
    <Private>False</Private>
  </Reference>
  <Reference Include="UnityEngine.CoreModule">
    <HintPath>..\Dependencies\UnityEngine.CoreModule.dll</HintPath>
    <Private>False</Private>
  </Reference>
</ItemGroup>

<!-- Copy your custom blueprints alongside your mod DLL -->
<ItemGroup>
  <None Include="Blueprints\*.bp">
    <CopyToOutputDirectory>PreserveNewest</CopyToOutputDirectory>
  </None>
</ItemGroup>
```

### 2. Declare `CompositeParts` in `Mod.Dependencies`

ModLoader ensures `CompositeParts` runs `Early_Load()` (applying Harmony patches) and `Load()` before your mod's `Load()` executes:

```csharp
using System.Collections.Generic;
using ModLoader;

public class MyMod : Mod
{
    public override string ModNameID => "MyCareerMod";
    public override string DisplayName => "My Career Mod";
    public override string Author => "YourName";
    public override string MinimumGameVersionNecessary => "1.5.9";
    public override string ModVersion => "1.0.0";

    private readonly Dictionary<string, string> _dependencies = new Dictionary<string, string>
    {
        { "CompositeParts", "1.0.0" }
    };

    public override Dictionary<string, string> Dependencies => _dependencies;
}
```

### 3. Register Blueprints in `Load()`

You can register from a `.bp` / `Blueprint.txt` file on disk or directly from an embedded/generated JSON string:

```csharp
using System.IO;
using CompositeParts.API;

public override void Load()
{
    string bpPath = Path.Combine(ModFolder, "Blueprints", "orbital_science_pod.bp");

    CompositePartsAPI.RegisterFromBlueprintFile(
        modId: ModNameID,
        partId: "orbital_science_pod",
        blueprintPath: bpPath,
        options: new CompositePartOptions
        {
            DisplayName = "Orbital Science Pod",
            Description = "Merged magnetometer and spectrometer experiment assembly.",
            Category = "Science",
            AnchorMode = CompositeAnchorMode.Centroid,
            RequireSingleConnectedComponent = true,
            ForwardSubPartUseEvents = true,
            Stageable = true,
            MassOverride = -1f,
            AllowOverlapWithoutClippingCheat = true,
            ConnectSurfacesOnOverlap = true,
            CustomMetadata = new Dictionary<string, string>
            {
                { "scienceYield", "25" }
            }
        }
    );
}
```

To register from an in-memory JSON string (for example, embedded resources or procedurally generated blueprints):

```csharp
CompositePartDefinition def = CompositePartsAPI.RegisterFromBlueprintJson(
    modId: ModNameID,
    partId: "procedural_probe",
    blueprintJson: myJsonString,
    options: new CompositePartOptions { DisplayName = "Procedural Probe" }
);
```

> **Runtime Part Name:** Every `partId` is prefixed with `cp_` unless it already starts with `cp_`. For example, `"orbital_science_pod"` becomes `"cp_orbital_science_pod"` in `Base.partsLoader.parts` and `Base.partsLoader.partVariants`. Use `CompositePartsAPI.ToRuntimePartName("orbital_science_pod")` to resolve it safely.

---

## Custom Blueprints & BP-Editing Reference

`CompositeParts` reads standard SFS `Blueprint.txt` JSON directly. You can build an assembly in the VAB, save the blueprint, copy `Blueprint.txt` as `my_part.bp`, and edit it freely.

### Supported SFS Blueprint JSON Structure

```json
{
  "center": 10.0,
  "parts": [
    {
      "n": "Probe",
      "p": { "x": 10.0, "y": 24.0 },
      "o": { "x": 1.0, "y": 1.0, "z": 0.0 },
      "t": "-Infinity",
      "N": { "width_original": 1.0, "height": 0.75 },
      "B": {},
      "T": { "color_tex": "Array", "shape_tex": "Default" },
      "burns": {
        "angle": 0.0,
        "intensity": 0.35,
        "x": 0.0,
        "top": "",
        "bottom": ""
      }
    },
    {
      "n": "Solar Panel",
      "p": { "x": 9.35, "y": 23.15 },
      "o": { "x": -0.7, "y": 0.7, "z": 90.0 },
      "t": "-Infinity",
      "N": { "width_original": 0.4, "height": 1.2 },
      "T": { "color_tex": "Array", "shape_tex": "Default" }
    }
  ],
  "joints": [
    { "a": 0, "b": 1 }
  ]
}
```

### How Each Blueprint Field Is Applied

| Blueprint Key | Meaning in `CompositeParts` |
| :--- | :--- |
| `n` | Exact SFS internal part name in `Base.partsLoader.parts` (e.g., `"Probe"`, `"Fuel Tank"`, `"Solar Panel"`, `"Strut"`, `"Parachute"`, `"Docking Port"`). |
| `p` (`x`, `y`) | World position in blueprint space. Normalized relative to the selected `AnchorMode`. |
| `o` (`x`, `y`, `z`) | `x` = horizontal scale/flip, `y` = vertical scale/flip, `z` = rotation in degrees. Applied to both `OrientationModule` and `Transform` (`localScale` / `localEulerAngles`). |
| `N` | Numeric `VariablesModule` overrides (`width_original`, `width_a`, `width_b`, `height`, `size`, `fuel_percent`, etc.). Written with `save = true`. |
| `B` | Boolean toggle `VariablesModule` overrides. Written with `save = true`. |
| `T` | String `VariablesModule` overrides (`color_tex`, `shape_tex`, etc.). `SkinModule` and color/tint modules are refreshed automatically. |
| `burns` | Re-entry scorch marks (`angle`, `intensity`, `x`, `top`, `bottom`). Applied via `BurnMark` without overwriting sibling renderers' `MaterialPropertyBlock`s. |
| `joints` (`a`, `b`) | Zero-based indices into `parts[]` defining explicit structural edges. |

### Connectivity & Anchor Modes

- **Connected Graph Validation**: `BlueprintCompiler` combines explicit `joints[]` with bounding-box overlap checks (expanded by `0.08 m` tolerance) to form a connectivity graph. If `RequireSingleConnectedComponent = true` and `ConnectedComponentCount > 1`, registration throws an `InvalidOperationException` listing how many disconnected islands exist. Set `RequireSingleConnectedComponent = false` if you intentionally want separated sub-parts welded into one rigid part.
- **Anchor Modes (`CompositeAnchorMode`)**:
  - `Centroid` (`0`): Centers the bounding box center at `(0, 0)`. Best for satellites, probes, and surface experiments.
  - `BottomCenter` (`1`): Places the bottom-center of the bounding box at `(0, 0)`. Best for engines, landing stages, and stack-mounted payloads.
  - `RootPart` (`2`): Uses `parts[0].p` as `(0, 0)`. Best when part index `0` is your primary structural hub.

---

## Manipulating Parts & Sub-Parts Programmatically

You can inspect and modify composite parts **before registration**, **on placed VAB parts**, or **on active flight rockets**.

### 1. Mutating a Compiled Definition Before Registration

Use `BlueprintCompiler.Compile` to build a `CompositePartDefinition`, adjust sub-parts, dimensions, mass, or metadata in C#, and then register it with `CompositePartsAPI.RegisterDefinition`:

```csharp
using CompositeParts.API;
using CompositeParts.Core;
using UnityEngine;

CompositePartOptions options = new CompositePartOptions
{
    DisplayName = "Custom Scaled Probe",
    Category = "Payload",
    AnchorMode = CompositeAnchorMode.BottomCenter
};

CompositePartDefinition def = BlueprintCompiler.Compile(
    ownerModId: ModNameID,
    partId: "scaled_probe",
    blueprintJson: rawJson,
    options: options
);

// Example: Scale every sub-part by 1.25x, recolor tanks, and override mass
foreach (CompositeSubPart sub in def.SubParts)
{
    sub.LocalPosition *= 1.25f;
    sub.Orientation = new Vector3(
        sub.Orientation.x * 1.25f,
        sub.Orientation.y * 1.25f,
        sub.Orientation.z
    );

    if (sub.PartName == "Fuel Tank")
    {
        sub.TextVariables["color_tex"] = "Color_Orange";
        sub.NumberVariables["fuel_percent"] = 1.0;
    }
}

def.TotalMass = 2.4f;
def.CenterOfMassOffset = new Vector2(0f, -0.15f);

CompositePartsAPI.RegisterDefinition(def);
```

### 2. Inspecting & Identifying Composite Parts at Runtime

```csharp
using CompositeParts.API;
using CompositeParts.Core;
using SFS.Parts;

// Check if any SFS Part is a composite part
if (CompositePartsAPI.IsCompositePart(part))
{
    // Fetch its definition (works with Part, partId, "cp_partId", or "(Clone)")
    if (CompositePartsAPI.TryGetDefinition(part, out CompositePartDefinition def))
    {
        string yield = def.CustomMetadata.TryGetValue("scienceYield", out string val) ? val : "0";
    }

    // Fetch the runtime controller attached to the spawned Part GameObject
    if (CompositePartsAPI.TryGetController(part, out CompositePartController controller))
    {
        // Access controller.Definition or controller.RootPart
    }
}
```

You can also enumerate all registered composite parts via `CompositePartsAPI.GetAllDefinitions()` or check `CompositePartsAPI.Count`.

### 3. Live Runtime Manipulation of Welded Sub-Parts

Every welded child inside a spawned composite `Part` carries a serialized `CompositeSubPartState` component. You can modify a sub-part's variables, scale, rotation, skin, or burn mark at runtime and immediately regenerate its procedural mesh and visuals:

```csharp
using System;
using CompositeParts.API;
using CompositeParts.Core;
using SFS.Parts;
using UnityEngine;

public static void RecolorAndScaleSubPart(Part compositeRoot, int targetSubIndex, string newColorTex, float newAngleDeg)
{
    if (!CompositePartsAPI.TryGetController(compositeRoot, out CompositePartController controller))
    {
        return;
    }

    CompositeSubPartState[] states = compositeRoot.GetComponentsInChildren<CompositeSubPartState>(true);
    foreach (CompositeSubPartState state in states)
    {
        if (state.SubPartIndex != targetSubIndex) continue;

        // 1. Update orientation (x = scaleX, y = scaleY, z = rotationDeg)
        state.Orientation = new Vector3(state.Orientation.x, state.Orientation.y, newAngleDeg);

        // 2. Update a string variable (e.g., color_tex) in StringKeys/StringValues
        int idx = Array.IndexOf(state.StringKeys, "color_tex");
        if (idx >= 0)
        {
            state.StringValues[idx] = newColorTex;
        }
        else
        {
            Array.Resize(ref state.StringKeys, state.StringKeys.Length + 1);
            Array.Resize(ref state.StringValues, state.StringValues.Length + 1);
            state.StringKeys[state.StringKeys.Length - 1] = "color_tex";
            state.StringValues[state.StringValues.Length - 1] = newColorTex;
        }

        // 3. Apply variables, orientation, and regenerate meshes/skins/burns
        CompositePartController.ApplyVariablesToSubPart(state.gameObject, state);
        CompositePartController.ApplyOrientationToSubPart(state.gameObject, state.Orientation);
        CompositePartController.RefreshSubPartSkinsAndMeshes(state.gameObject);
    }

    // Or refresh all sub-parts and re-tag VAB overlap polygons in one call:
    controller.EnsureVisualsInitialized(refreshMeshesAndSkins: true);
}
```

### 4. Accessing Child SFS Modules (Engines, Tanks, Solar Panels, etc.)

Because `CompositePartFactory` strips only the child `Part` component and keeps all functional child modules on the child `GameObject`s, SFS's `Part.GetModules<T>()` and Unity's `GetComponentsInChildren<T>(true)` find every welded module automatically:

```csharp
using SFS.Parts;
using SFS.Parts.Modules;

// Query all ResourceModules or EngineModules inside the composite part
ResourceModule[] resources = compositeRoot.GetComponentsInChildren<ResourceModule>(true);
EngineModule[] engines = compositeRoot.GetComponentsInChildren<EngineModule>(true);
```

---

## Events, Staging, Sub-Part Relays & Career Unlocks

### Subscribing to Activation & Staging Events

When a player clicks a composite part or triggers it via staging (`Rocket.UseParts`), `CompositePartController.OnCompositeUsed` fires and dispatches a `CompositePartContext` to your mod:

```csharp
CompositePartsAPI.SubscribeActivation("orbital_science_pod", ctx =>
{
    // ctx.Definition  -> CompositePartDefinition
    // ctx.RootPart    -> Spawned SFS Part instance
    // ctx.Rocket      -> Parent Rocket (null if somehow unattached)
    // ctx.UseData     -> SFS UsePartData
    // ctx.HitPolygon  -> Specific PolygonData clicked (useful to know WHICH sub-region was clicked)
    // ctx.FromStaging -> true if triggered from staging, false if clicked directly
    // ctx.ActionId    -> "stage", "use", or custom ID passed to EmitCustomAction
    // ctx.Timestamp   -> Time.timeAsDouble

    if (ctx.Rocket == null) return;
    double altitude = ctx.Rocket.location.position.Value.magnitude -
                      ctx.Rocket.location.planet.Value.Radius;
});
```

Additional event helpers:
- `CompositePartsAPI.SubscribeAllActivations(Action<CompositePartContext> handler)` — global listener for **all** composite parts across mods.
- `CompositePartsAPI.UnsubscribeActivation(string partId, Action<CompositePartContext> handler)` — remove a listener.
- `CompositePartsAPI.EmitCustomAction(Part rootPart, string actionId = "activate", UsePartData useData = null, PolygonData hitPolygon = null, bool fromStaging = false)` — programmatically trigger activation handlers with a custom `actionId`.

### Forwarding Sub-Part Actions (`ForwardSubPartUseEvents`)

If `ForwardSubPartUseEvents = true` (default), activating the composite part also invokes the original `onPartUsed` `UnityEvent`s preserved on welded sub-parts (`CompositeSubPartRelay`)—meaning welded parachutes, solar panels, or docking ports still execute their native SFS actions when triggered.

### Staging Support (`Stageable`)

Setting `Stageable = true` patches `StagingDrawer.CanStagePart` so players can assign your composite part to rocket stages (unless the root part explicitly has a `CannotStageModule`).

### Career Tech-Tree Unlocking (`IsUnlockedPredicate`)

Pass `IsUnlockedPredicate` in `CompositePartOptions` to control when a composite part is unlocked in Career mode (`CareerState.HasPart` patch). Welded sub-parts have their `OwnModule` stripped so DLC/tech locks never conflict with your predicate:

```csharp
new CompositePartOptions
{
    DisplayName = "Deep Space Magnetometer",
    IsUnlockedPredicate = def => MyCareerTechTree.IsNodeResearched("adv_science")
}
```

---

## Overlap & Surface Connection Without Part Clipping Cheat

Normally in SFS, when the **Part Clipping** cheat is **OFF**, overlapping two parts turns them gray (`inactiveGrid`) and blocks surface connections. `CompositeParts` includes `OverlapClipPatches` to keep overlaid composite parts full-color and surface-connected while leaving the Part Clipping cheat `false`.

### Configuration Options

1. **Mod-wide `Mods/CompositeParts/settings.json`** (auto-created on first run):
   ```json
   {
     "ConfigVersion": 2,
     "AllowOverlapWithoutClippingCheat": true,
     "OverlapScope": 1,
     "ConnectSurfacesOnOverlap": true,
     "PreservePartClippingCheatFlag": true
   }
   ```
   - `OverlapScope = 1` (`CompositePartsOnly`, default): Only overlaps involving at least one eligible composite part are allowed without the cheat. Unrelated vanilla parts overlapping each other still turn gray.
   - `OverlapScope = 0` (`AllParts`): Applies overlap & surface attachment globally to all parts in the VAB.

2. **In-Game VAB Keybindings (`Settings.cs`)**:
   - Press **`O`** (`ToggleOverlapKey`) in the VAB to toggle `AllowOverlapWithoutClippingCheat` live and refresh build grid colors immediately.
   - Additional configurable bindings in SFS Mod Settings: `MergeSelectionKey` (`M`), `InspectCompositeKey` (`K`), `ToggleOverlapKey` (`O`).

3. **Programmatic & Per-Part C# API**:
   ```csharp
   // Update global overlap settings from code and refresh VAB grid visuals
   CompositePartsAPI.ConfigureOverlapBehavior(
       allowOverlapWithoutClippingCheat: true,
       scope: CompositeOverlapScope.CompositePartsOnly,
       connectSurfacesOnOverlap: true
   );
   ```
   Or configure per part via `CompositePartOptions`:
   ```csharp
   new CompositePartOptions
   {
       AllowOverlapWithoutClippingCheat = true,
       ConnectSurfacesOnOverlap = true
   }
   ```

---

## Complete Dependent Mod Example

A working dependent mod is included in `ExampleDependentMod/CareerScienceExampleMod.cs`.

### Recommended `Mods/` Distribution Layout

```text
Spaceflight Simulator Game/Mods/
├── CompositeParts.dll
└── CareerScienceExampleMod/
    ├── CareerScienceExampleMod.dll
    └── Blueprints/
        └── orbital_science_pod.bp
```

### `CareerScienceExampleMod.cs`

```csharp
using System.Collections.Generic;
using System.IO;
using CompositeParts.API;
using ModLoader;
using SFS.UI;
using UnityEngine;

namespace CareerScienceExampleMod
{
    public class CareerScienceExampleMod : Mod
    {
        public override string ModNameID => "CareerScienceExample";
        public override string DisplayName => "Career Science Experiments (Example)";
        public override string Author => "CompositeParts SDK";
        public override string MinimumGameVersionNecessary => "1.5.9";
        public override string ModVersion => "1.0.0";
        public override string Description => "Registers a BP-edited multi-part assembly as a single Career science part.";

        private readonly Dictionary<string, string> _dependencies = new Dictionary<string, string>
        {
            { "CompositeParts", "1.0.0" }
        };

        public override Dictionary<string, string> Dependencies => _dependencies;

        private float _totalScienceCollected;

        public override void Load()
        {
            string bpPath = Path.Combine(ModFolder, "Blueprints", "orbital_science_pod.bp");

            CompositePartsAPI.RegisterFromBlueprintFile(
                modId: ModNameID,
                partId: "orbital_science_pod",
                blueprintPath: bpPath,
                options: new CompositePartOptions
                {
                    DisplayName = "Orbital Science Pod",
                    Description = "Merged BP-edited probe, magnetometer mast, and dual solar collectors.",
                    Category = "Science",
                    AnchorMode = CompositeAnchorMode.Centroid,
                    RequireSingleConnectedComponent = true,
                    ForwardSubPartUseEvents = true,
                    Stageable = true,
                    CustomMetadata = new Dictionary<string, string>
                    {
                        { "scienceYield", "25" },
                        { "experimentType", "orbital_magnetometer" }
                    }
                }
            );

            CompositePartsAPI.SubscribeActivation("orbital_science_pod", OnSciencePodActivated);
        }

        private void OnSciencePodActivated(CompositePartContext context)
        {
            if (context.Rocket == null) return;

            double altitudeMeters = context.Rocket.location.position.Value.magnitude -
                                    context.Rocket.location.planet.Value.Radius;

            float reward = altitudeMeters > 30000.0 ? 25f : 8f;
            _totalScienceCollected += reward;

            MsgDrawer.main?.Log($"Science Collected: +{reward} (Total: {_totalScienceCollected})");
            Debug.Log($"[CareerScienceExample] Experiment triggered at altitude {altitudeMeters:F0}m.");
        }
    }
}
```

---

## API Quick Reference

### `CompositeParts.API.CompositePartsAPI`

- `Count` (`int`) — Number of registered composite part definitions.
- `ToRuntimePartName(string partId)` — Returns `cp_<partId>`.
- `RegisterFromBlueprintFile(modId, partId, blueprintPath, options = null)` — Compiles & registers from a `.bp` / `Blueprint.txt` file.
- `RegisterFromBlueprintJson(modId, partId, blueprintJson, options = null)` — Compiles & registers from a raw JSON string.
- `RegisterDefinition(CompositePartDefinition definition)` — Registers a manually constructed or modified definition.
- `TryGetDefinition(string partIdOrRuntimeName, out CompositePartDefinition def)` — Looks up by `partId`, `cp_<partId>`, or `(Clone)` name.
- `TryGetDefinition(Part part, out CompositePartDefinition def)` — Looks up from a live `Part` instance.
- `GetAllDefinitions()` — Returns `IReadOnlyCollection<CompositePartDefinition>`.
- `IsCompositePart(Part part)` — Returns `true` if the `Part` is a composite part.
- `GetCompositeController(Part part)` / `TryGetController(Part part, out CompositePartController controller)` — Gets the attached `CompositePartController`.
- `SubscribeActivation(string partId, Action<CompositePartContext> handler)` — Subscribes to clicks/staging for a specific `partId`.
- `SubscribeAllActivations(Action<CompositePartContext> handler)` — Subscribes to activations across all composite parts.
- `UnsubscribeActivation(string partId, Action<CompositePartContext> handler)` — Unsubscribes a handler.
- `EmitCustomAction(Part rootPart, string actionId = "activate", UsePartData useData = null, PolygonData hitPolygon = null, bool fromStaging = false)` — Fires activation subscribers manually.
- `ConfigureOverlapBehavior(bool allowOverlapWithoutClippingCheat, CompositeOverlapScope scope = CompositeOverlapScope.CompositePartsOnly, bool connectSurfacesOnOverlap = true)` — Updates overlap config & refreshes VAB visuals.

### `CompositeParts.Core.CompositePartController`

- `Definition` — Resolved `CompositePartDefinition` (auto-rebinds across `Object.Instantiate` clones).
- `RootPart` — Root SFS `Part` component.
- `EnsureVariablesAndOrientationApplied()` — Re-applies serialized `CompositeSubPartState` variables and transforms.
- `EnsureVisualsInitialized(bool refreshMeshesAndSkins)` — Refreshes `MathModule`, `SkinModule`, color modules, procedural meshes, `BurnMark`s, and VAB overlap polygon tags.
- `ApplyVariablesToSubPart(GameObject subObj, CompositeSubPartState state)` — Writes `N`/`B`/`T` variables to `VariablesModule`.
- `ApplyOrientationToSubPart(GameObject subObj, Vector3 orientation)` — Applies `Orientation(x, y, z)` and local transform scale/rotation.
- `RefreshSubPartSkinsAndMeshes(GameObject subObj)` — Rebuilds meshes, skins, and colors on a child sub-part.
- `ApplyBurnDataToSubPart(GameObject subObj, CompositeSubPartState state, Transform compositeRoot)` — Applies scorch marks safely.

---

## Troubleshooting

- **`Blueprint for '...' has N disconnected part islands`**
  Your parts have gaps larger than `0.08 m` and no `joints[]` linking them. Either connect them in the VAB / add `{ "a": i, "b": j }` entries in `joints`, or set `RequireSingleConnectedComponent = false`.
- **`Sub-part '...' missing in PartsLoader`**
  The `"n"` string in your `.bp` file does not match an existing key in `Base.partsLoader.parts`. Check exact spelling/casing (e.g., `"Fuel Tank"`, `"Probe"`, `"Solar Panel"`).
- **Part does not appear in Career mode**
  Set `IsUnlockedPredicate` in `CompositePartOptions`, or leave it `null` (default) so `CareerState_HasPart_Patch` treats the composite part as unlocked.
- **Duplicate `CompositeParts.dll` load errors in ModLoader**
  Ensure your dependent mod's `.csproj` sets `<Private>False</Private>` on the `CompositeParts` reference and never copies `CompositeParts.dll` into your dependent mod's own subfolder.

- **Note on MSBuild / C# DLL Compilation**
  In web-only environments without `.NET Framework 4.8` / `msbuild` / `mono`, copy the generated `CompositeFeatureAndAnimator.cs` and `*_Registration.cs` files from the Blueprint Studio **Export** tab into your local `CompositeParts` solution alongside your SFS `Dependencies/` DLLs and build **Release | Any CPU** in Rider or with `msbuild CompositeParts.sln /p:Configuration=Release`.

  # Credits
- Gemini
