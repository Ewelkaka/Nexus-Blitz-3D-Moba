// Pure governor core: sustained-performance hysteresis shared by
// DeviceTierManager. Fed with frame deltas; returns the tier index to
// switch to, or -1 to stay. Mirrors web TierMonitor exactly (same
// windows, thresholds, cooldown) — both are unit-tested.
using System;

namespace AetherGame
{
    public class GovernorCore
    {
        public const int WindowFrames = 240;
        public const float DownFps = 25f;
        public const float UpFps = 55f;
        public const int DownWindows = 1;
        public const int UpWindows = 3;
        public const float CooldownSec = 30f;

        private float _acc;
        private int _frames;
        private int _badWindows;
        private int _goodWindows;
        private float _lastChange;

        // dtSec/nowSec in seconds. current/ceiling/floor are tier indices.
        // Returns the new tier index, or -1 when no change is suggested.
        public int Push(float dtSec, float nowSec, int current, int ceiling, int floor = 0)
        {
            if (!(dtSec > 0f) || !(dtSec < 1f)) return -1; // ignore hitches/pauses
            _acc += dtSec;
            _frames++;
            if (_frames < WindowFrames) return -1;
            float avgFps = _frames / _acc;
            _acc = 0f;
            _frames = 0;

            if (avgFps < DownFps) {
                _goodWindows = 0;
                _badWindows++;
                if (_badWindows >= DownWindows && current > floor
                    && nowSec - _lastChange >= CooldownSec) {
                    _badWindows = 0;
                    _lastChange = nowSec;
                    return current - 1;
                }
            } else if (avgFps > UpFps) {
                _badWindows = 0;
                _goodWindows++;
                if (_goodWindows >= UpWindows && current < ceiling
                    && nowSec - _lastChange >= CooldownSec) {
                    _goodWindows = 0;
                    _lastChange = nowSec;
                    return current + 1;
                }
            } else {
                _badWindows = 0;
                _goodWindows = 0;
            }
            return -1;
        }
    }
}
