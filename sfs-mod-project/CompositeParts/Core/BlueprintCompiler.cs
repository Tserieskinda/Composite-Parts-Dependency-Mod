using System;
using System.Collections.Generic;
using CompositeParts.API;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace CompositeParts.Core
{
    /// <summary>
    /// Parses SFS Blueprint JSON, analyzes connected components across joints and
    /// BP-edited bounding overlap, normalizes coordinates around the selected anchor,
    /// and produces a single deterministic CompositePartDefinition.
    /// </summary>
    public static class BlueprintCompiler
    {
        private const float OverlapToleranceMeters = 0.08f;

        public static CompositePartDefinition Compile(
            string ownerModId,
            string partId,
            string blueprintJson,
            CompositePartOptions options)
        {
            if (string.IsNullOrWhiteSpace(blueprintJson))
            {
                throw new ArgumentException("Blueprint JSON cannot be empty.", nameof(blueprintJson));
            }

            JObject root = JObject.Parse(blueprintJson);
            JArray partsArray = root["parts"] as JArray;
            if (partsArray == null || partsArray.Count == 0)
            {
                throw new InvalidOperationException("Blueprint contains zero parts.");
            }

            List<CompositeSubPart> rawSubParts = new List<CompositeSubPart>(partsArray.Count);
            for (int i = 0; i < partsArray.Count; i++)
            {
                JObject pObj = partsArray[i] as JObject;
                if (pObj == null) continue;

                CompositeSubPart sub = new CompositeSubPart
                {
                    Index = i,
                    PartName = pObj.Value<string>("n") ?? "Fuel Tank",
                    LocalPosition = ReadVector2(pObj["p"]),
                    Orientation = ReadVector3(pObj["o"], new Vector3(1f, 1f, 0f))
                };

                ReadNumberDict(pObj["N"] as JObject, sub.NumberVariables);
                ReadBoolDict(pObj["B"] as JObject, sub.ToggleVariables);
                ReadStringDict(pObj["T"] as JObject, sub.TextVariables);

                rawSubParts.Add(sub);
            }

            if (rawSubParts.Count == 0)
            {
                throw new InvalidOperationException("No valid part entries found in blueprint.");
            }

            // Build connectivity graph from explicit joints + geometric proximity for clipped/BP-edited parts
            List<CompositeJointEdge> edges = new List<CompositeJointEdge>();
            HashSet<long> edgeSet = new HashSet<long>();

            JArray jointsArray = root["joints"] as JArray;
            if (jointsArray != null)
            {
                for (int i = 0; i < jointsArray.Count; i++)
                {
                    JObject jObj = jointsArray[i] as JObject;
                    if (jObj == null) continue;

                    int a = jObj["a"] != null ? jObj.Value<int>("a") : -1;
                    int b = jObj["b"] != null ? jObj.Value<int>("b") : -1;
                    if (a >= 0 && b >= 0 && a < rawSubParts.Count && b < rawSubParts.Count && a != b)
                    {
                        AddEdge(a, b, false, edges, edgeSet);
                    }
                }
            }

            for (int i = 0; i < rawSubParts.Count; i++)
            {
                Rect rectA = EstimateSubPartRect(rawSubParts[i]);
                rectA = ExpandRect(rectA, OverlapToleranceMeters);
                for (int j = i + 1; j < rawSubParts.Count; j++)
                {
                    Rect rectB = EstimateSubPartRect(rawSubParts[j]);
                    if (rectA.Overlaps(rectB))
                    {
                        AddEdge(i, j, true, edges, edgeSet);
                    }
                }
            }

            int componentCount = CountConnectedComponents(rawSubParts.Count, edges);

            // Compute aggregate bounds, mass, and anchor normalization
            Rect worldBounds = EstimateSubPartRect(rawSubParts[0]);
            float totalMass = 0f;
            Vector2 weightedCom = Vector2.zero;

            for (int i = 0; i < rawSubParts.Count; i++)
            {
                Rect r = EstimateSubPartRect(rawSubParts[i]);
                worldBounds = UnionRect(worldBounds, r);

                float partMass = EstimateSubPartMass(rawSubParts[i]);
                totalMass += partMass;
                weightedCom += rawSubParts[i].LocalPosition * partMass;
            }

            if (totalMass <= 0.0001f) totalMass = 0.1f;
            Vector2 comWorld = weightedCom / totalMass;

            Vector2 anchorOffset;
            switch (options.AnchorMode)
            {
                case CompositeAnchorMode.BottomCenter:
                    anchorOffset = new Vector2(worldBounds.center.x, worldBounds.yMin);
                    break;
                case CompositeAnchorMode.RootPart:
                    anchorOffset = rawSubParts[0].LocalPosition;
                    break;
                default:
                    anchorOffset = worldBounds.center;
                    break;
            }

            for (int i = 0; i < rawSubParts.Count; i++)
            {
                rawSubParts[i].LocalPosition -= anchorOffset;
            }

            Rect localBounds = new Rect(
                worldBounds.xMin - anchorOffset.x,
                worldBounds.yMin - anchorOffset.y,
                worldBounds.width,
                worldBounds.height
            );

            CompositePartDefinition def = new CompositePartDefinition
            {
                PartId = partId,
                RuntimePartName = CompositePartsAPI.ToRuntimePartName(partId),
                OwnerModId = string.IsNullOrEmpty(ownerModId) ? "CompositeParts" : ownerModId,
                DisplayName = string.IsNullOrEmpty(options.DisplayName) ? partId : options.DisplayName,
                Description = options.Description ?? string.Empty,
                Category = string.IsNullOrEmpty(options.Category) ? "Composite" : options.Category,
                AnchorMode = options.AnchorMode,
                ForwardSubPartUseEvents = options.ForwardSubPartUseEvents,
                Stageable = options.Stageable,
                AllowOverlapWithoutClippingCheat = options.AllowOverlapWithoutClippingCheat,
                ConnectSurfacesOnOverlap = options.ConnectSurfacesOnOverlap,
                TotalMass = options.MassOverride > 0f ? options.MassOverride : totalMass,
                CenterOfMassOffset = comWorld - anchorOffset,
                LocalBounds = localBounds,
                ConnectedComponentCount = componentCount,
                IsSingleConnectedAssembly = componentCount == 1,
                RawBlueprintJson = blueprintJson,
                IsUnlockedPredicate = options.IsUnlockedPredicate,
                SubParts = rawSubParts,
                Joints = edges,
                CustomMetadata = options.CustomMetadata != null
                    ? new Dictionary<string, string>(options.CustomMetadata)
                    : new Dictionary<string, string>()
            };

            return def;
        }

        private static void AddEdge(int a, int b, bool inferred, List<CompositeJointEdge> edges, HashSet<long> edgeSet)
        {
            int min = Math.Min(a, b);
            int max = Math.Max(a, b);
            long key = ((long)min << 32) | (uint)max;
            if (!edgeSet.Add(key)) return;

            edges.Add(new CompositeJointEdge
            {
                PartIndexA = min,
                PartIndexB = max,
                InferredFromOverlap = inferred
            });
        }

        private static int CountConnectedComponents(int nodeCount, List<CompositeJointEdge> edges)
        {
            List<int>[] adj = new List<int>[nodeCount];
            for (int i = 0; i < nodeCount; i++) adj[i] = new List<int>();
            for (int i = 0; i < edges.Count; i++)
            {
                adj[edges[i].PartIndexA].Add(edges[i].PartIndexB);
                adj[edges[i].PartIndexB].Add(edges[i].PartIndexA);
            }

            bool[] visited = new bool[nodeCount];
            Queue<int> queue = new Queue<int>();
            int components = 0;

            for (int start = 0; start < nodeCount; start++)
            {
                if (visited[start]) continue;
                components++;
                visited[start] = true;
                queue.Enqueue(start);

                while (queue.Count > 0)
                {
                    int curr = queue.Dequeue();
                    List<int> neighbors = adj[curr];
                    for (int k = 0; k < neighbors.Count; k++)
                    {
                        int next = neighbors[k];
                        if (!visited[next])
                        {
                            visited[next] = true;
                            queue.Enqueue(next);
                        }
                    }
                }
            }

            return components;
        }

        private static Rect EstimateSubPartRect(CompositeSubPart sub)
        {
            double width = 1.0;
            double height = 1.0;

            if (sub.NumberVariables.TryGetValue("width_original", out double w)) width = Math.Max(0.15, w);
            else if (sub.NumberVariables.TryGetValue("size", out double s)) width = Math.Max(0.15, s);

            if (sub.NumberVariables.TryGetValue("height", out double h)) height = Math.Max(0.15, h);

            float sx = Math.Abs(sub.Orientation.x) > 0.01f ? Math.Abs(sub.Orientation.x) : 1f;
            float sy = Math.Abs(sub.Orientation.y) > 0.01f ? Math.Abs(sub.Orientation.y) : 1f;

            float finalW = (float)width * sx;
            float finalH = (float)height * sy;

            float rad = sub.Orientation.z * Mathf.Deg2Rad;
            float cos = Math.Abs(Mathf.Cos(rad));
            float sin = Math.Abs(Mathf.Sin(rad));

            float rotW = finalW * cos + finalH * sin;
            float rotH = finalW * sin + finalH * cos;

            return new Rect(
                sub.LocalPosition.x - rotW * 0.5f,
                sub.LocalPosition.y - rotH * 0.5f,
                rotW,
                rotH
            );
        }

        private static float EstimateSubPartMass(CompositeSubPart sub)
        {
            double w = 1.0;
            double h = 1.0;
            sub.NumberVariables.TryGetValue("width_original", out w);
            sub.NumberVariables.TryGetValue("height", out h);
            if (w <= 0) w = 1.0;
            if (h <= 0) h = 1.0;

            float area = (float)(w * h * Math.Max(0.1f, Math.Abs(sub.Orientation.x)) * Math.Max(0.1f, Math.Abs(sub.Orientation.y)));
            return Mathf.Clamp(area * 0.22f, 0.04f, 50f);
        }

        private static Rect ExpandRect(Rect r, float margin)
        {
            return new Rect(r.xMin - margin, r.yMin - margin, r.width + margin * 2f, r.height + margin * 2f);
        }

        private static Rect UnionRect(Rect a, Rect b)
        {
            float xMin = Math.Min(a.xMin, b.xMin);
            float yMin = Math.Min(a.yMin, b.yMin);
            float xMax = Math.Max(a.xMax, b.xMax);
            float yMax = Math.Max(a.yMax, b.yMax);
            return new Rect(xMin, yMin, xMax - xMin, yMax - yMin);
        }

        private static Vector2 ReadVector2(JToken token)
        {
            if (token == null) return Vector2.zero;
            return new Vector2(token.Value<float>("x"), token.Value<float>("y"));
        }

        private static Vector3 ReadVector3(JToken token, Vector3 fallback)
        {
            if (token == null) return fallback;
            return new Vector3(
                token["x"] != null ? token.Value<float>("x") : fallback.x,
                token["y"] != null ? token.Value<float>("y") : fallback.y,
                token["z"] != null ? token.Value<float>("z") : fallback.z
            );
        }

        private static void ReadNumberDict(JObject obj, Dictionary<string, double> target)
        {
            if (obj == null) return;
            foreach (KeyValuePair<string, JToken> kv in obj)
            {
                if (kv.Value != null && double.TryParse(kv.Value.ToString(), out double val))
                {
                    target[kv.Key] = val;
                }
            }
        }

        private static void ReadBoolDict(JObject obj, Dictionary<string, bool> target)
        {
            if (obj == null) return;
            foreach (KeyValuePair<string, JToken> kv in obj)
            {
                if (kv.Value != null && bool.TryParse(kv.Value.ToString(), out bool val))
                {
                    target[kv.Key] = val;
                }
            }
        }

        private static void ReadStringDict(JObject obj, Dictionary<string, string> target)
        {
            if (obj == null) return;
            foreach (KeyValuePair<string, JToken> kv in obj)
            {
                if (kv.Value != null)
                {
                    target[kv.Key] = kv.Value.ToString();
                }
            }
        }
    }
}
