using System.Collections.Generic;
using CompositeParts.API;
using SFS.Parts;
using SFS.Parts.Modules;
using UnityEngine;

namespace CompositeParts.Core
{
    /// <summary>
    /// Preserves a sub-part's original onPartUsed UnityEvent on its child Transform
    /// after stripping the duplicate Part component so Rocket/Joints treat the assembly as 1 part.
    /// </summary>
    public class CompositeSubPartRelay : MonoBehaviour
    {
        public int SubPartIndex;
        public string SubPartName;
        public UsePartUnityEvent ForwardedOnPartUsed;
    }

    /// <summary>
    /// Attached to the root GameObject of every composite Part prefab and spawned instance.
    /// Re-binds Definition across Unity Object.Instantiate clones and routes click/staging
    /// activations to CompositePartsAPI subscribers and welded sub-part receivers.
    /// </summary>
    public class CompositePartController : MonoBehaviour
    {
        [SerializeField, HideInInspector]
        private string _partId;

        [SerializeField, HideInInspector]
        private Part _rootPart;

        private CompositePartDefinition _definition;
        private readonly List<CompositeSubPartRelay> _subPartRelays = new List<CompositeSubPartRelay>();
        private bool _relaysCached;

        public CompositePartDefinition Definition
        {
            get
            {
                EnsureInitialized();
                return _definition;
            }
        }

        public Part RootPart
        {
            get
            {
                EnsureInitialized();
                return _rootPart;
            }
        }

        public void Initialize(CompositePartDefinition definition, Part rootPart)
        {
            _definition = definition;
            _partId = definition != null ? definition.PartId : string.Empty;
            _rootPart = rootPart != null ? rootPart : GetComponent<Part>();
            RefreshRelays();
        }

        private void Awake()
        {
            EnsureInitialized();
        }

        public void EnsureInitialized()
        {
            if (_rootPart == null)
            {
                _rootPart = GetComponent<Part>();
            }

            if (_definition == null)
            {
                string lookupKey = !string.IsNullOrEmpty(_partId) ? _partId : gameObject.name;
                CompositePartsAPI.TryGetDefinition(lookupKey, out _definition);
                if (_definition != null && string.IsNullOrEmpty(_partId))
                {
                    _partId = _definition.PartId;
                }
            }

            if (!_relaysCached)
            {
                RefreshRelays();
            }
        }

        public void RefreshRelays()
        {
            _subPartRelays.Clear();
            CompositeSubPartRelay[] found = GetComponentsInChildren<CompositeSubPartRelay>(true);
            for (int i = 0; i < found.Length; i++)
            {
                if (found[i] != null)
                {
                    _subPartRelays.Add(found[i]);
                }
            }
            _relaysCached = true;
        }

        public void OnCompositeUsed(UsePartData data, PolygonData hitPolygon = null, bool fromStaging = false)
        {
            EnsureInitialized();
            if (_definition == null || _rootPart == null) return;

            string actionId = fromStaging ? "stage" : "use";
            CompositePartsAPI.EmitCustomAction(_rootPart, actionId, data, hitPolygon, fromStaging);

            // Invoke any runtime listeners added directly to the root part's UnityEvent
            if (_rootPart.onPartUsed != null && _rootPart.onPartUsed.GetPersistentEventCount() == 0)
            {
                _rootPart.onPartUsed.Invoke(data);
            }

            if (_definition.ForwardSubPartUseEvents)
            {
                for (int i = 0; i < _subPartRelays.Count; i++)
                {
                    CompositeSubPartRelay relay = _subPartRelays[i];
                    if (relay != null && relay.ForwardedOnPartUsed != null)
                    {
                        relay.ForwardedOnPartUsed.Invoke(data);
                    }
                }
            }
        }
    }
}
