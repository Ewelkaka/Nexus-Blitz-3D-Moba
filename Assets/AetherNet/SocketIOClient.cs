// Minimal Socket.IO v5 client on EngineIoClient: namespace connect plus
// JSON event packets ("42[\"name\",{...}]"). No acks, no binary — the
// Aether Rift server uses neither. Thread-safe dispatch via main-thread pump.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Threading.Tasks;
using UnityEngine;

namespace AetherNet
{
    public class SocketIOClient : IDisposable
    {
        private readonly EngineIoClient _io = new EngineIoClient();
        private readonly Dictionary<string, List<Action<string>>> _handlers = new Dictionary<string, List<Action<string>>>();
        private readonly ConcurrentQueue<Action> _mainThread = new ConcurrentQueue<Action>();

        public bool Connected { get; private set; }
        /// <summary>Server socket id from the 40 handshake (== our entity id).</summary>
        public string SocketId { get; private set; }
        public bool TransportOpen => _io.Connected;
        public event Action OnConnected;
        public event Action<string> OnRawError;

        public async Task ConnectAsync(string host, int port)
        {
            _io.PacketReceived += HandlePacket;
            await _io.ConnectAsync(host, port).ConfigureAwait(false);
            // Namespace connect (default "/").
            await _io.SendAsync("40").ConfigureAwait(false);
        }

        public void On(string eventName, Action<string> handler)
        {
            if (!_handlers.TryGetValue(eventName, out var list)) {
                list = new List<Action<string>>();
                _handlers[eventName] = list;
            }
            list.Add(handler);
        }

        public void Emit(string eventName, string jsonArg)
        {
            // Fire-and-forget from the Unity thread; transport serializes sends.
            _ = _io.SendAsync("42[\"" + eventName + "\"," + (string.IsNullOrEmpty(jsonArg) ? "{}" : jsonArg) + "]");
        }

        public void EmitJson<T>(string eventName, T payload)
        {
            Emit(eventName, JsonUtility.ToJson(payload));
        }

        /// <summary>Call every Unity Update: runs queued handlers on the main thread.</summary>
        public void Pump()
        {
            while (_mainThread.TryDequeue(out var a)) {
                try { a(); } catch (Exception e) {
                    try { OnRawError?.Invoke(e.Message); } catch { }
                }
            }
        }

        private void HandlePacket(string packet)
        {
            if (string.IsNullOrEmpty(packet)) return;
            char kind = packet[0];
            if (kind == '0') return; // engine.io open (sid unused: single socket)
            if (kind == '4' && packet.Length > 1 && packet[1] == '0') {
                Connected = true;
                string sid = null;
                string tail = packet.Length > 2 ? packet.Substring(2) : "";
                if (tail.StartsWith("{")) {
                    try {
                        var hs = JsonUtility.FromJson<HandshakeData>(tail);
                        if (hs != null) sid = hs.sid;
                    } catch { }
                }
                if (!string.IsNullOrEmpty(sid)) SocketId = sid;
                _mainThread.Enqueue(() => { try { OnConnected?.Invoke(); } catch { } });
                return;
            }
            // Event packet: 42["name",payload]. 41/44 (disconnect) ignored here.
            if (kind != '4' || packet.Length < 2 || packet[1] != '2') return;
            // Event packet: 42["name",payload...] — split top-level JSON array.
            string body = packet.Substring(2);
            int nameEnd = FindStringEnd(body, 2);
            if (nameEnd < 0) return;
            string name = body.Substring(2, nameEnd - 2);
            string payload = "{}";
            int comma = body.IndexOf(',', nameEnd);
            if (comma >= 0) {
                int arrEnd = body.LastIndexOf(']');
                if (arrEnd > comma) payload = body.Substring(comma + 1, arrEnd - comma - 1).Trim();
                if (payload.Length == 0) payload = "{}";
            }
            if (!_handlers.TryGetValue(name, out var list)) return;
            string captured = payload;
            var snapshot = new List<Action<string>>(list);
            _mainThread.Enqueue(() => {
                foreach (var h in snapshot) {
                    try { h(captured); } catch { }
                }
            });
        }

        [Serializable]
        public class HandshakeData
        {
            public string sid;
        }

        private static int FindStringEnd(string s, int start)
        {
            for (int i = start; i < s.Length; i++) {
                if (s[i] == '\\') { i++; continue; }
                if (s[i] == '"') return i;
            }
            return -1;
        }

        public void Dispose()
        {
            _io.Dispose();
        }
    }
}
