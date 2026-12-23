// Slice entity views: one primitive GameObject per networked entity,
// interpolated toward server positions. Programmer art (documented);
// the local Valkyrie uses the real RFA model via HeroView.
using System.Collections.Generic;
using UnityEngine;
using AetherNet;

namespace AetherGame
{
    public class EntityViews : MonoBehaviour
    {
        private readonly Dictionary<string, GameObject> _views = new Dictionary<string, GameObject>();
        private readonly Dictionary<string, Vector3> _serverPos = new Dictionary<string, Vector3>();
        private Material _blue;
        private Material _red;
        private Material _neutral;

        private void Awake()
        {
            _blue = new Material(Shader.Find("Standard")) { color = new Color(0.23f, 0.51f, 0.96f) };
            _red = new Material(Shader.Find("Standard")) { color = new Color(0.94f, 0.27f, 0.27f) };
            _neutral = new Material(Shader.Find("Standard")) { color = new Color(0.55f, 0.55f, 0.58f) };
        }

        private void OnEnable()
        {
            // Guarded (D27.2): Instance can be null when the scene plays
            // before NetRunner wakes; OnDisable already guards the same way.
            if (GameClient.Instance != null) GameClient.Instance.SnapshotsUpdated += Sync;
        }

        private void OnDisable()
        {
            if (GameClient.Instance != null) GameClient.Instance.SnapshotsUpdated -= Sync;
        }

        private void Update()
        {
            float k = NetRules.InterpFactor(Time.deltaTime);
            foreach (var kv in _views) {
                if (!_serverPos.TryGetValue(kv.Key, out var goal)) continue;
                var pos = kv.Value.transform.position;
                kv.Value.transform.position = NetRules.ShouldSnap(Vector3.Distance(pos, goal))
                    ? goal
                    : Vector3.Lerp(pos, goal, k);
            }
        }

        private Material MatFor(string team)
        {
            if (team == "BLUE") return _blue;
            if (team == "RED") return _red;
            return _neutral;
        }

        private void Sync()
        {
            var client = GameClient.Instance;
            if (client == null) return;
            var seen = new HashSet<string>();
            foreach (var e in client.Entities.Values) {
                seen.Add(e.id);
                if (!_views.TryGetValue(e.id, out var go) || go == null) {
                    go = SpawnView(e, client);
                    _views[e.id] = go;
                }
                // Visual grounding on the v2 terrain (D27.2): height is 0 on
                // lanes/pads/pit, so gameplay areas are unchanged; sim stays 2D.
                var ex = e.pos != null ? e.pos.x : 0f;
                var ez = e.pos != null ? e.pos.y : 0f;
                var p = new Vector3(ex, EnvironmentData.SampleHeight(ex, ez), ez);
                _serverPos[e.id] = p;
                if (NetRules.ShouldSnap(Vector3.Distance(go.transform.position, p))) {
                    go.transform.position = p; // snap on teleport/respawn
                }
                go.SetActive(!e.isDead);
            }
            var dead = new List<string>();
            foreach (var id in _views.Keys) {
                if (!seen.Contains(id)) dead.Add(id);
            }
            foreach (var id in dead) {
                Destroy(_views[id]);
                _views.Remove(id);
                _serverPos.Remove(id);
            }
        }

        private GameObject SpawnView(EntityDto e, GameClient client)
        {
            if (e.id == client.MyEntityId && e.heroId == "valkyrie") {
                var hero = HeroView.TrySpawn(e);
                if (hero != null) return hero;
            }
            if (e.type == "MINION") {
                // Stage-B1 shared meshes; capsule fallback below when missing.
                var minion = MinionArt.TrySpawn(e.minionType, e.team);
                if (minion != null) {
                    minion.name = e.type + ":" + e.id;
                    var mstart = new Vector3(e.pos != null ? e.pos.x : 0f, EnvironmentData.SampleHeight(e.pos != null ? e.pos.x : 0f, e.pos != null ? e.pos.y : 0f), e.pos != null ? e.pos.y : 0f);
                    minion.transform.position = mstart;
                    _serverPos[e.id] = mstart;
                    return minion;
                }
            }
            if (e.type == "MONSTER" || e.type == "BOSS") {
                // Stage-B3 shared meshes; sphere fallback below when missing.
                var beast = MonsterArt.TrySpawn(e.type, e.radius);
                if (beast != null) {
                    beast.name = e.type + ":" + e.id;
                    var bstart = new Vector3(e.pos != null ? e.pos.x : 0f, EnvironmentData.SampleHeight(e.pos != null ? e.pos.x : 0f, e.pos != null ? e.pos.y : 0f), e.pos != null ? e.pos.y : 0f);
                    beast.transform.position = bstart;
                    _serverPos[e.id] = bstart;
                    return beast;
                }
            }
            if (e.type == "TOWER" || e.type == "NEXUS" || e.type == "INHIBITOR") {
                // Stage-B2 shared meshes; primitive fallback below when missing.
                var structure = StructureArt.TrySpawn(e.type, e.team);
                if (structure != null) {
                    structure.name = e.type + ":" + e.id;
                    var sstart = new Vector3(e.pos != null ? e.pos.x : 0f, EnvironmentData.SampleHeight(e.pos != null ? e.pos.x : 0f, e.pos != null ? e.pos.y : 0f), e.pos != null ? e.pos.y : 0f);
                    structure.transform.position = sstart;
                    _serverPos[e.id] = sstart;
                    return structure;
                }
            }
            if (e.type == "TERRAIN") {
                // Stage-A shared meshes; cube fallback below when missing.
                var art = TerrainArt.TrySpawn(e.terrainType, e.radius);
                if (art != null) {
                    art.name = e.type + ":" + e.id;
                    var astart = new Vector3(e.pos != null ? e.pos.x : 0f, EnvironmentData.SampleHeight(e.pos != null ? e.pos.x : 0f, e.pos != null ? e.pos.y : 0f), e.pos != null ? e.pos.y : 0f);
                    art.transform.position = astart;
                    _serverPos[e.id] = astart;
                    return art;
                }
            }
            PrimitiveType prim = PrimitiveType.Capsule;
            float s = 1f;
            float y = 1f;
            switch (e.type) {
                case "CHAMPION": prim = PrimitiveType.Capsule; s = 2.2f; y = 2.2f; break;
                case "MINION":
                    prim = PrimitiveType.Capsule;
                    s = e.minionType == "RANGED" ? 0.9f : 1.3f;
                    y = s;
                    break;
                case "TOWER": prim = PrimitiveType.Cylinder; s = 3f; y = 4f; break;
                case "NEXUS": prim = PrimitiveType.Sphere; s = 5f; y = 3f; break;
                case "INHIBITOR": prim = PrimitiveType.Cube; s = 3f; y = 1.5f; break;
                case "MONSTER": prim = PrimitiveType.Sphere; s = 1.6f; y = 1.2f; break;
                case "BOSS": prim = PrimitiveType.Sphere; s = 4f; y = 3f; break;
                case "PROJECTILE": prim = PrimitiveType.Sphere; s = 0.5f; y = 0.5f; break;
                case "TERRAIN": prim = PrimitiveType.Cube; s = 2f; y = 1f; break;
                default: prim = PrimitiveType.Sphere; s = 1f; y = 1f; break;
            }
            var go = GameObject.CreatePrimitive(prim);
            go.name = e.type + ":" + e.id;
            go.transform.localScale = new Vector3(s, s, s);
            var rend = go.GetComponent<Renderer>();
            if (rend != null) rend.material = MatFor(e.team);
            var start = new Vector3(e.pos != null ? e.pos.x : 0f, y, e.pos != null ? e.pos.y : 0f);
            go.transform.position = start;
            _serverPos[e.id] = new Vector3(start.x, EnvironmentData.SampleHeight(start.x, start.z), start.z);
            return go;
        }
    }
}
