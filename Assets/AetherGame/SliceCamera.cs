// Isometric follow camera (mirrors the web client: 850 dist, fov 70,
// wheel zoom 0.65-1.5). Attach to Main Camera.
using UnityEngine;

namespace AetherGame
{
    [RequireComponent(typeof(Camera))]
    public class SliceCamera : MonoBehaviour
    {
        private new Camera camera;
        private float _zoom = 1f;
        private float _zoomSm = 1f;
        private bool _snapped;

        private void Awake()
        {
            camera = GetComponent<Camera>();
            camera.fieldOfView = 70f;
        }

        private void LateUpdate()
        {
            var client = AetherNet.GameClient.Instance;
            if (client == null) return;
            float wheel = Input.GetAxis("Mouse ScrollWheel");
            if (Mathf.Abs(wheel) > 0.0001f) {
                _zoom = Mathf.Clamp(_zoom - Mathf.Sign(wheel) * 0.08f, 0.65f, 1.5f);
            }
            _zoomSm += (_zoom - _zoomSm) * Mathf.Min(1f, Time.deltaTime * 8f);
            var me = client.MyEntity();
            Vector3 target = me != null && me.pos != null
                ? new Vector3(me.pos.x, 0f, me.pos.y)
                : new Vector3(1500f, 0f, 1000f);
            float[] clamped = NetRules.ClampToArena(target.x, target.z, 250f);
            target.x = clamped[0];
            target.z = clamped[1];
            var goal = new Vector3(target.x, 680f * _zoomSm, target.z + 510f * _zoomSm);
            if (!_snapped) {
                transform.position = goal;
                _snapped = true;
            } else {
                transform.position = Vector3.Lerp(transform.position, goal, 0.1f);
            }
            transform.LookAt(target);
        }
    }
}
