// Local Valkyrie view: real RFA model (Assets/Resources/Heroes/Valkyrie)
// driven by the Playable API (works identically in editor and players).
// Clip mapping mirrors the export profile; state priority mirrors the web
// rig (death > attack > hit > run > idle).
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

namespace AetherGame
{
    public class HeroView : MonoBehaviour
    {
        private const string MODEL_PATH = "Heroes/Valkyrie/RFA_Model";
        private const string CLIPS_PATH = "Heroes/Valkyrie";

        private PlayableGraph _graph;
        private AnimationMixerPlayable _mixer;
        private readonly Dictionary<string, int> _slots = new Dictionary<string, int>();
        private string _entityId;
        private string _state = "";
        private bool _graphLive;

        /// <summary>Active animation state (drives tests and debug overlays).</summary>
        public string CurrentState => _state;

        public static GameObject TrySpawn(AetherNet.EntityDto e)
        {
            var model = Resources.Load<GameObject>(MODEL_PATH);
            if (model == null) return null;
            var clips = Resources.LoadAll<AnimationClip>(CLIPS_PATH);
            if (clips == null || clips.Length == 0) return null;
            var go = Instantiate(model);
            go.name = "ValkyrieV2:" + e.id;
            // Normalize like the web rig: feet ~y0, readable MOBA height.
            var rend = go.GetComponentInChildren<SkinnedMeshRenderer>();
            float h = 1.8f;
            if (rend != null && rend.sharedMesh != null) {
                h = Mathf.Max(0.5f, rend.sharedMesh.bounds.size.y);
            }
            go.transform.localScale = Vector3.one * (3.2f / h);
            var view = go.AddComponent<HeroView>();
            view._entityId = e.id;
            if (!view.BuildGraph(go, clips)) {
                Destroy(go);
                return null;
            }
            var col = go.AddComponent<CapsuleCollider>();
            col.height = 3.4f;
            col.center = new Vector3(0f, 1.7f, 0f);
            return go;
        }

        private static AnimationClip PickClip(AnimationClip[] clips, string token)
        {
            AnimationClip best = null;
            int bestLen = int.MaxValue;
            foreach (var c in clips) {
                if (c == null || c.name == null) continue;
                if (c.name.ToLowerInvariant().Contains(token)) {
                    if (c.name.Length < bestLen) { bestLen = c.name.Length; best = c; }
                }
            }
            return best;
        }

        private bool BuildGraph(GameObject go, AnimationClip[] clips)
        {
            _graph = PlayableGraph.Create("Valkyrie");
            var output = AnimationPlayableOutput.Create(_graph, "out", go.GetComponent<Animator>() ?? go.AddComponent<Animator>());
            _mixer = AnimationMixerPlayable.Create(_graph, 6);
            output.SetSourcePlayable(_mixer);
            var map = new KeyValuePair<string, AnimationClip>[] {
                new KeyValuePair<string, AnimationClip>("Idle", PickClip(clips, "combatidle") ?? PickClip(clips, "idle")),
                new KeyValuePair<string, AnimationClip>("Run", PickClip(clips, "runforward")),
                new KeyValuePair<string, AnimationClip>("Attack", PickClip(clips, "attack")),
                new KeyValuePair<string, AnimationClip>("Death", PickClip(clips, "death")),
                new KeyValuePair<string, AnimationClip>("Hit", PickClip(clips, "takingdamage")),
                new KeyValuePair<string, AnimationClip>("Victory", PickClip(clips, "ability")),
            };
            int i = 0;
            foreach (var kv in map) {
                if (kv.Value == null) continue;
                var p = AnimationClipPlayable.Create(_graph, kv.Value);
                p.SetTime(0);
                _mixer.ConnectInput(i, p, 0);
                _slots[kv.Key] = i;
                i++;
            }
            if (_slots.Count == 0) {
                _graph.Destroy();
                return false;
            }
            _graph.Play();
            _graphLive = true;
            SetState("Idle");
            return true;
        }

        private void SetState(string s)
        {
            if (!_slots.TryGetValue(s, out var idx)) {
                if (!_slots.TryGetValue("Idle", out idx)) return;
                s = "Idle";
            }
            for (int k = 0; k < _mixer.GetInputCount(); k++) {
                _mixer.SetInputWeight(k, k == idx ? 1f : 0f);
            }
            _state = s;
        }

        private void Update()
        {
            if (!_graphLive) return;
            var client = AetherNet.GameClient.Instance;
            if (client == null) return;
            if (!client.Entities.TryGetValue(_entityId, out var e) || e == null) return;
            string victory = NetRules.VictoryPose(client.Phase.ToString(), client.MatchWinner, client.MyTeam);
            if (victory != null) {
                if (victory != _state) SetState(victory);
                return;
            }
            double nowMs = (System.DateTime.UtcNow - new System.DateTime(1970, 1, 1)).TotalMilliseconds;
            string want = "Idle";
            if (e.isDead) want = "Death";
            else if (nowMs - e.lastAttackTime < 900) want = "Attack";
            else if (nowMs - e.lastDamageTime < 350) want = "Hit";
            else if (e.isMoving) want = "Run";
            if (want != _state) SetState(want);
        }

        private void OnDestroy()
        {
            if (_graphLive && _graph.IsValid()) _graph.Destroy();
            _graphLive = false;
        }
    }
}
