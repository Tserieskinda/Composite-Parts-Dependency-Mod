using System.Collections.Generic;
using System.IO;
using CompositeParts.API;
using ModLoader;
using SFS.UI;
using UnityEngine;

namespace CareerScienceExampleMod
{
    /// <summary>
    /// Example Career / Science mod that uses CompositeParts as a dependency
    /// instead of building custom Unity AssetBundle parts.
    /// </summary>
    public class CareerScienceExampleMod : Mod
    {
        public override string ModNameID => "CareerScienceExample";
        public override string DisplayName => "Career Science Experiments (Example)";
        public override string Author => "CompositeParts SDK";
        public override string MinimumGameVersionNecessary => "1.5.9";
        public override string ModVersion => "1.0.0";
        public override string Description => "Demonstrates registering a BP-edited multi-part assembly as a single Career science experiment part.";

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
                    Description = "Merged BP-edited probe, magnetometer mast, and dual solar collectors. Activate in orbit to collect science.",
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

            if (MsgDrawer.main != null)
            {
                MsgDrawer.main.Log("Science Collected: +" + reward + " (Total: " + _totalScienceCollected + ")");
            }

            Debug.Log("[CareerScienceExample] Experiment triggered at altitude " + altitudeMeters.ToString("F0") + "m.");
        }
    }
}
