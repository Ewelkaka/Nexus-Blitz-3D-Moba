// Connection lifecycle rules (pure, testable, no Unity dependencies).
namespace AetherNet
{
    public static class ConnectRules
    {
        // Transport drop outside a match must release the client back to the
        // connect screen; otherwise Connect() refuses (not Disconnected) and
        // the UI dead-ends with a dead socket. In-match drops reconnect.
        public static bool ShouldResetToDisconnected(string phase, bool transportOpen)
        {
            if (transportOpen) return false;
            return phase == "Connecting" || phase == "Lobby" || phase == "Draft"
                || phase == "Starting" || phase == "Over";
        }
    }
}
