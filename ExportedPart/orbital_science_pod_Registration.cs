using System.Collections.Generic;
using System.IO;
using CompositeParts.API;
using ModLoader;
using SFS.UI;

namespace CareerScienceExample
{
    public class CareerScienceExampleEntry : Mod
    {
        public override string ModNameID => "CareerScienceExample";
        public override string DisplayName => "Orbital Science Pod Mod";
        public override string Author => "YourName";
        public override string MinimumGameVersionNecessary => "1.5.9";
        public override string ModVersion => "1.0.0";
        public override string Description => "Uses CompositeParts to merge 7 parts into orbital_science_pod.";

        private readonly Dictionary<string, string> _dependencies = new Dictionary<string, string>
        {
            { "CompositeParts", "1.0.0" }
        };
        public override Dictionary<string, string> Dependencies => _dependencies;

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
                    Description = "Merged BP-edited probe, magnetometer mast, and dual solar collectors for Career science.",
                    Category = "Science",
                    AnchorMode = CompositeAnchorMode.Centroid,
                    RequireSingleConnectedComponent = true,
                    ForwardSubPartUseEvents = true,
                    Stageable = true,
                    AllowOverlapWithoutClippingCheat = true,
                    ConnectSurfacesOnOverlap = true,
                    MassOverride = -1f,
                    CustomMetadata = new Dictionary<string, string>
                    {
                        { "scienceYield", "25" }
                    }
                }
            );

            CompositePartsAPI.SubscribeActivation("orbital_science_pod", ctx =>
            {
                if (ctx.Rocket == null) return;
                double alt = ctx.Rocket.location.position.Value.magnitude - ctx.Rocket.location.planet.Value.Radius;
                if (alt < 30000.0) { MsgDrawer.main?.Log("Reach space (>30km) to run experiment."); return; }
                MsgDrawer.main?.Log("Orbital Science Pod: +25 Science collected!");
            });
        }
    }
}