using System;
using System.Collections.Generic;
using SFS.Parts;
using SFS.Parts.Modules;
using SFS.World;
using UnityEngine;

namespace CompositeParts.API
{
    public enum CompositeAnchorMode
    {
        Centroid = 0,
        BottomCenter = 1,
        RootPart = 2
    }

    public class CompositePartOptions
    {
        public string DisplayName = "Composite Part";
        public string Description = "Dynamically compiled multi-part assembly.";
        public string Category = "Composite";
        public CompositeAnchorMode AnchorMode = CompositeAnchorMode.Centroid;
        public bool RequireSingleConnectedComponent = true;
        public bool ForwardSubPartUseEvents = true;
        public bool Stageable = true;
        public float MassOverride = -1f;
        public bool AllowOverlapWithoutClippingCheat = true;
        public bool ConnectSurfacesOnOverlap = true;
        public bool CosmeticOnly = false;
        public string[] BlockedModules = Array.Empty<string>();
        public CompositePropertyOverrides PropertyOverrides;
        public List<CompositeAnimationSpec> Animations = new List<CompositeAnimationSpec>();
        public int CrewCapacity = 0;
        public Vector2 CrewHatchOffset = Vector2.zero;
        public Func<CompositePartDefinition, bool> IsUnlockedPredicate;
        public Dictionary<string, string> CustomMetadata = new Dictionary<string, string>();
    }

    public class CompositeBurnData
    {
        public float Angle;
        public float Intensity;
        public float X;
        public string Top = string.Empty;
        public string Bottom = string.Empty;
    }

    public class CompositeSubPart
    {
        public int Index;
        public string PartName;
        public Vector2 LocalPosition;
        public Vector3 Orientation; // x = scaleX, y = scaleY, z = rotationDeg
        public Dictionary<string, double> NumberVariables = new Dictionary<string, double>();
        public Dictionary<string, bool> ToggleVariables = new Dictionary<string, bool>();
        public Dictionary<string, string> TextVariables = new Dictionary<string, string>();
        public CompositeBurnData Burns;
    }

    public class CompositeJointEdge
    {
        public int PartIndexA;
        public int PartIndexB;
        public bool InferredFromOverlap;
    }

    public class CompositePartDefinition
    {
        public string PartId;
        public string RuntimePartName;
        public string OwnerModId;
        public string DisplayName;
        public string Description;
        public string Category;
        public CompositeAnchorMode AnchorMode;
        public bool ForwardSubPartUseEvents;
        public bool Stageable = true;
        public bool AllowOverlapWithoutClippingCheat = true;
        public bool ConnectSurfacesOnOverlap = true;
        public bool CosmeticOnly = false;
        public string[] BlockedModules = Array.Empty<string>();
        public CompositePropertyOverrides PropertyOverrides;
        public List<CompositeAnimationSpec> Animations = new List<CompositeAnimationSpec>();
        public int CrewCapacity = 0;
        public Vector2 CrewHatchOffset = Vector2.zero;
        public float TotalMass;
        public Vector2 CenterOfMassOffset;
        public Rect LocalBounds;
        public int ConnectedComponentCount;
        public bool IsSingleConnectedAssembly;
        public string RawBlueprintJson;
        public Func<CompositePartDefinition, bool> IsUnlockedPredicate;
        public List<CompositeSubPart> SubParts = new List<CompositeSubPart>();
        public List<CompositeJointEdge> Joints = new List<CompositeJointEdge>();
        public Dictionary<string, string> CustomMetadata = new Dictionary<string, string>();
    }

    public class CompositePartContext
    {
        public CompositePartDefinition Definition;
        public Part RootPart;
        public Rocket Rocket;
        public UsePartData UseData;
        public PolygonData HitPolygon;
        public bool FromStaging;
        public string ActionId;
        public double Timestamp;
    }

    public class CompositePackManifest
    {
        public string OwnerModId;
        public string PartId;
        public string DisplayName;
        public string Description;
        public string Category = "Composite";
        public string BlueprintFile;
        public CompositeAnchorMode AnchorMode = CompositeAnchorMode.Centroid;
        public bool RequireSingleConnectedComponent = true;
        public bool ForwardSubPartUseEvents = true;
        public bool Stageable = true;
        public float MassOverride = -1f;
        public bool AllowOverlapWithoutClippingCheat = true;
        public bool ConnectSurfacesOnOverlap = true;
        public bool CosmeticOnly = false;
        public string[] BlockedModules = Array.Empty<string>();
        public CompositePropertyOverrides PropertyOverrides;
        public List<CompositeAnimationSpec> Animations = new List<CompositeAnimationSpec>();
        public int CrewCapacity = 0;
        public Vector2 CrewHatchOffset = Vector2.zero;
        public Dictionary<string, string> CustomMetadata = new Dictionary<string, string>();

        public CompositePartOptions ToOptions()
        {
            return new CompositePartOptions
            {
                DisplayName = string.IsNullOrEmpty(DisplayName) ? PartId : DisplayName,
                Description = Description ?? string.Empty,
                Category = string.IsNullOrEmpty(Category) ? "Composite" : Category,
                AnchorMode = AnchorMode,
                RequireSingleConnectedComponent = RequireSingleConnectedComponent,
                ForwardSubPartUseEvents = CosmeticOnly ? false : ForwardSubPartUseEvents,
                Stageable = Stageable,
                MassOverride = MassOverride,
                AllowOverlapWithoutClippingCheat = AllowOverlapWithoutClippingCheat,
                ConnectSurfacesOnOverlap = ConnectSurfacesOnOverlap,
                CosmeticOnly = CosmeticOnly,
                BlockedModules = BlockedModules != null ? (string[])BlockedModules.Clone() : Array.Empty<string>(),
                PropertyOverrides = PropertyOverrides != null ? PropertyOverrides.Clone() : null,
                Animations = Animations != null ? CloneAnimations(Animations) : new List<CompositeAnimationSpec>(),
                CrewCapacity = CrewCapacity,
                CrewHatchOffset = CrewHatchOffset,
                CustomMetadata = CustomMetadata ?? new Dictionary<string, string>()
            };
        }

        private static List<CompositeAnimationSpec> CloneAnimations(List<CompositeAnimationSpec> source)
        {
            List<CompositeAnimationSpec> list = new List<CompositeAnimationSpec>(source.Count);
            for (int i = 0; i < source.Count; i++)
            {
                if (source[i] != null) list.Add(source[i].Clone());
            }
            return list;
        }
    }
}
