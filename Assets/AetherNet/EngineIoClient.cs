// Minimal Engine.IO v4 client over ClientWebSocket (no packages needed).
// Supports exactly what the Aether Rift server uses: open handshake,
// server pings (auto-pong), and text packets. One socket = one instance.
using System;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace AetherNet
{
    public class EngineIoClient : IDisposable
    {
        private ClientWebSocket _ws;
        private CancellationTokenSource _cts;
        private readonly SemaphoreSlim _sendLock = new SemaphoreSlim(1, 1);

        public bool Connected => _ws != null && _ws.State == WebSocketState.Open;

        /// <summary>Raw engine.io packets received ("0{...}", "2", "40", "42[...]")</summary>
        public event Action<string> PacketReceived;

        public async Task ConnectAsync(string host, int port)
        {
            DisposeSocket();
            _ws = new ClientWebSocket();
            _cts = new CancellationTokenSource();
            var uri = new Uri($"ws://{host}:{port}/socket.io/?EIO=4&transport=websocket");
            await _ws.ConnectAsync(uri, _cts.Token).ConfigureAwait(false);
            _ = Task.Run(ReceiveLoop);
        }

        public async Task SendAsync(string packet)
        {
            if (!Connected) throw new InvalidOperationException("engine.io not connected");
            var bytes = Encoding.UTF8.GetBytes(packet);
            await _sendLock.WaitAsync().ConfigureAwait(false);
            try {
                await _ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, _cts.Token).ConfigureAwait(false);
            } finally {
                _sendLock.Release();
            }
        }

        private async Task ReceiveLoop()
        {
            var buf = new byte[65536];
            var sb = new StringBuilder();
            try {
                while (Connected && !_cts.IsCancellationRequested) {
                    sb.Length = 0;
                    WebSocketReceiveResult r;
                    do {
                        r = await _ws.ReceiveAsync(new ArraySegment<byte>(buf), _cts.Token).ConfigureAwait(false);
                        if (r.MessageType == WebSocketMessageType.Close) return;
                        sb.Append(Encoding.UTF8.GetString(buf, 0, r.Count));
                    } while (!r.EndOfMessage);
                    var packet = sb.ToString();
                    if (packet.Length == 0) continue;
                    if (packet[0] == '2') {
                        // Engine.io ping -> immediate pong (do not surface).
                        await SendAsync("3").ConfigureAwait(false);
                        continue;
                    }
                    try { PacketReceived?.Invoke(packet); } catch { /* subscriber error: ignore */ }
                }
            } catch {
                // Socket closed or cancelled: receiver exits silently.
            }
        }

        private void DisposeSocket()
        {
            try { _cts?.Cancel(); } catch { }
            try { _cts?.Dispose(); } catch { }
            try { _ws?.Dispose(); } catch { }
            _ws = null;
            _cts = null;
        }

        public void Dispose()
        {
            DisposeSocket();
            try { _sendLock.Dispose(); } catch { }
        }
    }
}
