# CompositeParts — SFS Dependency Mod

A Spaceflight Simulator (SFS) ModLoader dependency mod that compiles connected, BP-edited multi-part blueprints into single atomic custom parts at runtime. Designed so Career, Science, Colony, and Payload mods can register rich composite parts without building Unity `.pack` AssetBundles.

## Compiling in JetBrains Rider

1. **Install .NET Framework 4.8 Targeting Pack**
   - Windows: Visual Studio Build Tools or JetBrains Rider `.NET Framework 4.8 Developer Pack`.
   - Linux/macOS: `mono` / `.NET SDK` with `Microsoft.NETFramework.ReferenceAssemblies.net48` NuGet or Mono BCL.
2. **Copy SFS Managed Assemblies into `Dependencies/`**
   Copy the following DLLs from `Spaceflight Simulator Game/Spaceflight Simulator_Data/Managed/` into `sfs-mod-project/Dependencies/`:
   - `0Harmony.dll`
   - `Assembly-CSharp.dll`
   - `Newtonsoft.Json.dll`
   - `UnityEngine.dll`
   - `UnityEngine.CoreModule.dll`
   - `UnityEngine.Physics2DModule.dll`
   - `UnityEngine.UI.dll`
   - `UnityEngine.UIModule.dll`
3. **Configure `CompositeParts/env.props`**
   Copy `CompositeParts/env.props.example` to `CompositeParts/env.props` and set `<ModsFolder>` to your `Spaceflight Simulator Game/Mods` path.
4. **Open `CompositeParts.sln` in JetBrains Rider**
   Select **Release | Any CPU** and build the solution (`Ctrl+Shift+B` / `Cmd+Shift+B`). `CompositeParts.dll` will be copied automatically to your SFS `Mods` folder.

## Using `CompositeParts` as a Dependency in Your Mod

1. Add `CompositeParts.dll` as a project reference (`Private = False`).
2. Declare `"CompositeParts"` in your `Mod.Dependencies`:
   ```csharp
   private readonly Dictionary<string, string> _dependencies = new Dictionary<string, string>
   {
       { "CompositeParts", "1.0.0" }
   };
   ```
3. Register any SFS `Blueprint.txt` JSON in `Load()`:
   ```csharp
   CompositePartsAPI.RegisterFromBlueprintFile(
       modId: ModNameID,
       partId: "career_science_pod",
       blueprintPath: Path.Combine(ModFolder, "Blueprints", "orbital_science_pod.bp"),
       options: new CompositePartOptions
       {
           DisplayName = "Orbital Science Pod",
           Description = "Merged magnetometer and spectrometer experiment assembly.",
           Category = "Science",
           AnchorMode = CompositeAnchorMode.Centroid
       }
   );
   ```
4. Subscribe to part activation events:
   ```csharp
   CompositePartsAPI.SubscribeActivation("career_science_pod", ctx =>
   {
       // Award science, consume power, or trigger custom career logic
   });
   ```

## Overlap & Surface Connection Without Part Clipping Cheat

When SFS's **Part Clipping** cheat is turned OFF, overlapping two parts normally turns them gray (`inactiveGrid`) and prevents surface connections. `CompositeParts` includes a configurable setting to keep overlaid parts full-color and surface-connected while leaving the cheat flag `false`:

- **Mod-wide `settings.json`** (auto-created in `Mods/CompositeParts/settings.json`, or toggled live in the VAB with **`O`**):
  - `AllowOverlapWithoutClippingCheat` (`true` by default)
  - `OverlapScope`: `"CompositePartsOnly"` (default — normal parts still obey Part Clipping) or `"AllParts"`
  - `ConnectSurfacesOnOverlap`: `true` (allows stacked/overlaid composite parts to form surface/joint attachments)
- **Per-part & API configuration**:
  ```csharp
  CompositePartsAPI.RegisterFromBlueprintFile(
      modId: ModNameID,
      partId: "career_science_pod",
      blueprintPath: bpPath,
      options: new CompositePartOptions
      {
          AllowOverlapWithoutClippingCheat = true,
          ConnectSurfacesOnOverlap = true
      }
  );
  ```

