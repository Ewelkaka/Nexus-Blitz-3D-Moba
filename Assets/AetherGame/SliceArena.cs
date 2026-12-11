// Slice arena dressing (code-only): dark ground plane sized to the map
// (3000x2000) plus a center line. Real art comes with the art pass.
using UnityEngine;

namespace AetherGame
{
    public class SliceArena : MonoBehaviour
    {
        private void Awake()
        {
            var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
            ground.name = "Ground";
            ground.transform.SetParent(transform, false);
            ground.transform.localScale = new Vector3(300f, 1f, 200f);
            ground.transform.position = new Vector3(1500f, 0f, 1000f);
            var mat = new Material(Shader.Find("Standard")) { color = new Color(0.07f, 0.09f, 0.14f) };
            mat.SetFloat("_Glossiness", 0f);
            var rend = ground.GetComponent<Renderer>();
            if (rend != null) rend.material = mat;

            var mid = GameObject.CreatePrimitive(PrimitiveType.Cube);
            mid.name = "MidLine";
            mid.transform.SetParent(transform, false);
            mid.transform.localScale = new Vector3(4f, 0.5f, 2000f);
            mid.transform.position = new Vector3(1500f, 0.25f, 1000f);
            var midMat = new Material(Shader.Find("Standard")) {
                color = new Color(0.2f, 0.5f, 0.9f),
            };
            midMat.SetColor("_EmissionColor", new Color(0.1f, 0.25f, 0.5f));
            midMat.EnableKeyword("_EMISSION");
            var midRend = mid.GetComponent<Renderer>();
            if (midRend != null) midRend.material = midMat;
        }
    }
}
