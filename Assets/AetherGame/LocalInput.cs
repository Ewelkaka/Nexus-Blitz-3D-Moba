// Slice input: right-click attack-move, Q/W/E/R targeted at cursor,
// LeftShift dodge toward cursor, S stop. Server validates everything.
using UnityEngine;

namespace AetherGame
{
    public class LocalInput : MonoBehaviour
    {
        private Camera _cam;

        private void Awake()
        {
            _cam = Camera.main;
        }

        private bool CursorGround(out Vector3 hit)
        {
            hit = Vector3.zero;
            if (_cam == null) _cam = Camera.main;
            if (_cam == null) return false;
            var ray = _cam.ScreenPointToRay(Input.mousePosition);
            var plane = new Plane(Vector3.up, 0f);
            float dist;
            if (!plane.Raycast(ray, out dist)) return false;
            hit = ray.GetPoint(dist);
            return true;
        }

        private void Update()
        {
            var client = AetherNet.GameClient.Instance;
            if (client == null || client.Phase != AetherNet.ClientPhase.InGame) return;
            Vector3 hit;
            if (Input.GetMouseButtonDown(1) && CursorGround(out hit)) {
                client.SendAttackMove(hit.x, hit.z);
            }
            if (Input.GetKeyDown(KeyCode.Q) && CursorGround(out hit)) client.SendAbility("q", hit.x, hit.z);
            if (Input.GetKeyDown(KeyCode.W) && CursorGround(out hit)) client.SendAbility("w", hit.x, hit.z);
            if (Input.GetKeyDown(KeyCode.E) && CursorGround(out hit)) client.SendAbility("e", hit.x, hit.z);
            if (Input.GetKeyDown(KeyCode.R) && CursorGround(out hit)) client.SendAbility("r", hit.x, hit.z);
            if ((Input.GetKeyDown(KeyCode.LeftShift) || Input.GetKeyDown(KeyCode.RightShift)) && CursorGround(out hit)) {
                client.SendDodge(hit.x, hit.z);
            }
            if (Input.GetKeyDown(KeyCode.S)) client.SendStop();
        }
    }
}
