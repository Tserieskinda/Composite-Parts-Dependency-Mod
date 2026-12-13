import slnFile from '../../sfs-mod-project/CompositeParts.sln?raw';
import readmeFile from '../../sfs-mod-project/README.md?raw';
import csprojFile from '../../sfs-mod-project/CompositeParts/CompositeParts.csproj?raw';
import envPropsFile from '../../sfs-mod-project/CompositeParts/env.props.example?raw';
import assemblyInfoFile from '../../sfs-mod-project/CompositeParts/Properties/AssemblyInfo.cs?raw';
import modCsFile from '../../sfs-mod-project/CompositeParts/CompositePartsMod.cs?raw';
import settingsCsFile from '../../sfs-mod-project/CompositeParts/Settings.cs?raw';
import defCsFile from '../../sfs-mod-project/CompositeParts/API/CompositePartDefinition.cs?raw';
import apiCsFile from '../../sfs-mod-project/CompositeParts/API/CompositePartsAPI.cs?raw';
import compilerCsFile from '../../sfs-mod-project/CompositeParts/Core/BlueprintCompiler.cs?raw';
import controllerCsFile from '../../sfs-mod-project/CompositeParts/Core/CompositePartController.cs?raw';
import factoryCsFile from '../../sfs-mod-project/CompositeParts/Core/CompositePartFactory.cs?raw';
import coreSettingsCsFile from '../../sfs-mod-project/CompositeParts/Core/CompositePartsSettings.cs?raw';
import patchesCsFile from '../../sfs-mod-project/CompositeParts/Patches/CompositeModPatches.cs?raw';
import overlapPatchesCsFile from '../../sfs-mod-project/CompositeParts/Patches/OverlapClipPatches.cs?raw';
import exampleCsprojFile from '../../sfs-mod-project/ExampleDependentMod/CareerScienceExampleMod.csproj?raw';
import exampleModCsFile from '../../sfs-mod-project/ExampleDependentMod/CareerScienceExampleMod.cs?raw';
import exampleBpFile from '../../sfs-mod-project/ExampleDependentMod/Blueprints/orbital_science_pod.bp?raw';

export interface ModProjectFile {
  path: string;
  language: 'csharp' | 'xml' | 'json' | 'markdown' | 'sln';
  role: string;
  content: string;
}

export const MOD_PROJECT_FILES: ModProjectFile[] = [
  {
    path: 'CompositeParts.sln',
    language: 'sln',
    role: 'JetBrains Rider / MSBuild solution containing CompositeParts & CareerScienceExampleMod',
    content: slnFile,
  },
  {
    path: 'README.md',
    language: 'markdown',
    role: 'JetBrains Rider compilation checklist and Dependency API guide',
    content: readmeFile,
  },
  {
    path: 'CompositeParts/CompositeParts.csproj',
    language: 'xml',
    role: '.NET Framework 4.8 project file referencing SFS Managed DLLs',
    content: csprojFile,
  },
  {
    path: 'CompositeParts/env.props.example',
    language: 'xml',
    role: 'Local SFS Mods folder path template for post-build DLL copy',
    content: envPropsFile,
  },
  {
    path: 'CompositeParts/CompositePartsMod.cs',
    language: 'csharp',
    role: 'ModLoader entry point, Harmony initialization, and manifest loader',
    content: modCsFile,
  },
  {
    path: 'CompositeParts/Settings.cs',
    language: 'csharp',
    role: 'ModKeybindings configuration for in-game VAB shortcuts',
    content: settingsCsFile,
  },
  {
    path: 'CompositeParts/API/CompositePartsAPI.cs',
    language: 'csharp',
    role: 'Public static dependency API for registering blueprints and subscribing to activation events',
    content: apiCsFile,
  },
  {
    path: 'CompositeParts/API/CompositePartDefinition.cs',
    language: 'csharp',
    role: 'Data models for CompositePartDefinition, CompositeSubPart, options, and context',
    content: defCsFile,
  },
  {
    path: 'CompositeParts/Core/BlueprintCompiler.cs',
    language: 'csharp',
    role: 'SFS Blueprint JSON parser, BFS connectivity validator, and anchor normalizer',
    content: compilerCsFile,
  },
  {
    path: 'CompositeParts/Core/CompositePartFactory.cs',
    language: 'csharp',
    role: 'Dynamic Part, VariantRef, PickCategory, and Composed_Float prefab builder for SFS 1.7',
    content: factoryCsFile,
  },
  {
    path: 'CompositeParts/Core/CompositePartsSettings.cs',
    language: 'csharp',
    role: 'Persistent settings.json config for overlap-without-clipping-cheat and surface connections',
    content: coreSettingsCsFile,
  },
  {
    path: 'CompositeParts/Core/CompositePartController.cs',
    language: 'csharp',
    role: 'Runtime MonoBehaviour welding sub-parts and forwarding Rocket.UseParts activations',
    content: controllerCsFile,
  },
  {
    path: 'CompositeParts/Patches/CompositeModPatches.cs',
    language: 'csharp',
    role: 'Harmony patches on PartsLoader.Awake, PickGridUI, CareerState, StagingDrawer, Rocket.UseParts, and RocketManager',
    content: patchesCsFile,
  },
  {
    path: 'CompositeParts/Patches/OverlapClipPatches.cs',
    language: 'csharp',
    role: 'Harmony patches keeping overlaid VAB parts full-color and surface-connected while Part Clipping cheat is off',
    content: overlapPatchesCsFile,
  },
  {
    path: 'CompositeParts/Properties/AssemblyInfo.cs',
    language: 'csharp',
    role: 'Assembly metadata for CompositeParts.dll',
    content: assemblyInfoFile,
  },
  {
    path: 'ExampleDependentMod/CareerScienceExampleMod.csproj',
    language: 'xml',
    role: 'Sample dependent mod project referencing CompositeParts',
    content: exampleCsprojFile,
  },
  {
    path: 'ExampleDependentMod/CareerScienceExampleMod.cs',
    language: 'csharp',
    role: 'Career science mod consuming CompositePartsAPI with orbital experiment rewards',
    content: exampleModCsFile,
  },
  {
    path: 'ExampleDependentMod/Blueprints/orbital_science_pod.bp',
    language: 'json',
    role: 'Sample BP-edited blueprint compiled into a single Science part',
    content: exampleBpFile,
  },
];
