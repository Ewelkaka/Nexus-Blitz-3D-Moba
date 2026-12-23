// D27.2 evidence capture: opens the REAL Slice scene, enters Play Mode
// (SliceArena builds terrain + scatter in Awake), renders the main camera
// to PNG files under docs/D27_2_Screenshots/, then quits. Run (GUI editor,
// not -batchmode -nographics, so the camera actually renders):
//   Unity.exe -projectPath . -executeMethod EnvironmentCapture.Run -logFile <log>
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

[InitializeOnLoad]
public static class EnvironmentCapture
{
    private static int _frames;
    private static bool _played;
    private static bool _cap1;
    private static bool _cap2;
    private static bool _subscribed;
    private static bool _armed;

    static EnvironmentCapture()
    {
        // Survives the domain reload that entering Play Mode triggers;
        // a plain += in Run() is dropped by that reload and never fires.
        if (!_subscribed)
        {
            _subscribed = true;
            EditorApplication.update += OnUpdate;
        }
    }

    public static void Run()
    {
        // Arm only on explicit invocation: the [InitializeOnLoad] update
        // subscription must stay inert during PlayMode tests and normal
        // editor use (it previously hijacked the camera in capture tests).
        _armed = true;
        EditorPrefs.SetBool("D27CaptureArmed", true); // survives the play-mode domain reload
        EditorSceneManager.OpenScene("Assets/Scenes/Slice.unity");
        EditorApplication.delayCall += () => { EditorApplication.isPlaying = true; };
    }

    private static void OnUpdate()
    {
        if (!_armed && !EditorPrefs.GetBool("D27CaptureArmed", false)) return;
        if (!_played)
        {
            if (EditorApplication.isPlaying) { _played = true; _frames = 0; }
            return;
        }
        if (!EditorApplication.isPlaying)
        {
            if (_cap2) { EditorPrefs.SetBool("D27CaptureArmed", false); EditorApplication.Exit(0); }
            return;
        }
        _frames++;
        var cam = Camera.main;
        if (cam == null) return;
        if (_frames == 45 && !_cap1)
        {
            RenderToPng(cam, "unity-terrain-overview.png");
            _cap1 = true;
            // Second shot: jungle close-up with the follow camera disabled.
            var follow = cam.GetComponent("SliceCamera") as Behaviour;
            if (follow != null) follow.enabled = false;
            cam.transform.position = new Vector3(800f, 430f, 780f);
            cam.transform.LookAt(new Vector3(800f, 0f, 400f));
        }
        if (_frames >= 55 && _cap1 && !_cap2)
        {
            RenderToPng(cam, "unity-terrain-jungle.png");
            _cap2 = true;
            EditorApplication.isPlaying = false;
        }
    }

    private static void RenderToPng(Camera cam, string fileName)
    {
        const int w = 1280, h = 720;
        var rt = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32);
        var prev = cam.targetTexture;
        cam.targetTexture = rt;
        cam.Render();
        RenderTexture.active = rt;
        var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
        tex.Apply();
        cam.targetTexture = prev;
        RenderTexture.active = null;
        var dir = Path.Combine(Application.dataPath, "..", "docs", "D27_2_Screenshots");
        Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, fileName);
        File.WriteAllBytes(path, tex.EncodeToPNG());
        Debug.Log($"D27CAPTURE {path}");
        Object.DestroyImmediate(tex);
        rt.Release();
        Object.DestroyImmediate(rt);
    }
}
