#if UNITY_EDITOR
// Aether Rift: headless GLB exporter for the Unity Spark asset pipeline.
//
// Install: copy the SparkExporter/ folder into your Unity project's Assets/.
// Requires the UnityGLTF package (Window > Package Manager > Add package
// from git URL > https://github.com/KhronosGroup/UnityGLTF.git).
//
// Driven by tools/spark/unity-export.ps1, or manually:
//   Unity.exe -batchmode -nographics -projectPath <proj> -executeMethod SparkExporter.Export.Run
//     -exportPath "<dir>" [-exportFilter <substr>] [-exportOne <assetPath>]
//     [-clipFolders <a;b>] [-noRemap] -quit -logFile <file>
//
// Prefabs are read from Assets/SparkExport/ (one GLB per prefab).
// Before export, the RFA profile renames the instance bones to the Aether
// Rift contract and rebuilds the Animator with contract state names, using
// clips loaded from -clipFolders (default: RFA pack animations). The source
// pack on disk is never modified. -noRemap exports the prefab untouched
// (for assets already authored on the contract).
// Progress lines (parsed by the wrapper):
//   SPARK-EXPORT OK <path> | SPARK-EXPORT FAIL <prefab> <reason> | SPARK-EXPORT DONE ok=<n> fail=<m>

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityGLTF;

namespace SparkExporter
{
	public static class Export
	{
		private const string SourceFolder = "Assets/SparkExport";
		private static readonly string[] DefaultClipFolders = { "Assets/RFA/Common/Animations" };

		// RFA profile: source bone (exact, case-insensitive) -> contract bone.
		private static readonly Dictionary<string, string> BoneMap =
			new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
			{
				{ "hand_r", "Wrist.R" }, { "hand_l", "Wrist.L" },
				{ "lowerarm_r", "LowerArm.R" }, { "lowerarm_l", "LowerArm.L" },
				{ "upperarm_r", "Shoulder.R" }, { "upperarm_l", "Shoulder.L" },
				{ "calf_r", "LowerLeg.R" }, { "calf_l", "LowerLeg.L" },
				{ "spine_03", "Chest" },
				{ "head", "Head" },
			};

		// RFA profile: contract state <- source clip matched by substring
		// against "clipName|sourceAssetPath" (first by shortest name wins).
		// State names satisfy BOTH the rig prefs and the validator gates.
		private struct ClipMapEntry
		{
			public string State;
			public string Token;
			public float Speed;
		}
		private static readonly ClipMapEntry[] ClipMap = {
			new ClipMapEntry { State = "Idle_Sword", Token = "combatidle", Speed = 1f },
			new ClipMapEntry { State = "Walk", Token = "runforward", Speed = 0.5f },
			new ClipMapEntry { State = "Run", Token = "runforward", Speed = 1f },
			new ClipMapEntry { State = "Attack_Sword_Slash", Token = "_attack", Speed = 1f },
			new ClipMapEntry { State = "Death", Token = "death", Speed = 1f },
			new ClipMapEntry { State = "HitRecieve", Token = "takingdamage", Speed = 1f },
			new ClipMapEntry { State = "Victory_Wave", Token = "ability", Speed = 1f },
		};

		private static string Arg(string name)
		{
			var args = Environment.GetCommandLineArgs();
			for (int i = 0; i + 1 < args.Length; i++)
			{
				if (string.Equals(args[i], name, StringComparison.OrdinalIgnoreCase))
					return args[i + 1];
			}
			return null;
		}

		private static string OneLine(string s)
		{
			return (s ?? string.Empty).Replace('\r', ' ').Replace('\n', ' ');
		}

		private static bool HasFlag(string name)
		{
			return Environment.GetCommandLineArgs()
				.Any((a) => string.Equals(a, name, StringComparison.OrdinalIgnoreCase));
		}

		private static string RemapPath(string path)
		{
			var parts = path.Split('/');
			for (int i = 0; i < parts.Length; i++)
			{
				string mapped;
				if (BoneMap.TryGetValue(parts[i], out mapped)) parts[i] = mapped;
			}
			return string.Join("/", parts);
		}

		private static bool Resolves(Transform root, string path)
		{
			if (string.IsNullOrEmpty(path)) return true;
			return root.Find(path) != null;
		}

		// Clip paths baked by DCC tools are relative to the FBX scene root
		// (e.g. "SK_RFA/...") while the prefab nests the model child under the
		// export root (e.g. "RFA_Model/SK_RFA/..."). Rebase each path onto the
		// form that actually resolves — trying the path as-is, then prefixed
		// with each direct child, then with the first segment swapped — and
		// keep the original when nothing verifies.
		private static string TryRebase(Transform root, string path)
		{
			if (Resolves(root, path)) return path;
			foreach (Transform k in root)
			{
				string prefixed = k.name + "/" + path;
				if (Resolves(root, prefixed)) return prefixed;
			}
			int slash = path.IndexOf('/');
			if (slash <= 0) return path;
			string rest = path.Substring(slash + 1);
			foreach (Transform k in root)
			{
				string swapped = k.name + "/" + rest;
				if (Resolves(root, swapped)) return swapped;
			}
			return path;
		}

		// Rewrites a CLONE's curve bindings to the renamed bones and rebases
		// stale root prefixes. Never touches the source asset on disk.
		private static int RewriteClipBindings(AnimationClip clip, Transform exportRoot)
		{
			int moved = 0;
			foreach (var b in AnimationUtility.GetCurveBindings(clip))
				moved += MoveBinding(clip, b, TryRebase(exportRoot, RemapPath(b.path)), false) ? 1 : 0;
			foreach (var b in AnimationUtility.GetObjectReferenceCurveBindings(clip))
				moved += MoveBinding(clip, b, TryRebase(exportRoot, RemapPath(b.path)), true) ? 1 : 0;
			return moved;
		}

		private static bool MoveBinding(AnimationClip clip, EditorCurveBinding b, string path, bool objRef)
		{
			if (path == b.path) return false;
			var nb = b;
			nb.path = path;
			if (objRef)
			{
				var keys = AnimationUtility.GetObjectReferenceCurve(clip, b);
				AnimationUtility.SetObjectReferenceCurve(clip, nb, keys);
				AnimationUtility.SetObjectReferenceCurve(clip, b, null);
			}
			else
			{
				var curve = AnimationUtility.GetEditorCurve(clip, b);
				AnimationUtility.SetEditorCurve(clip, nb, curve);
				AnimationUtility.SetEditorCurve(clip, b, null);
			}
			return true;
		}

		private static List<AnimationClip> LoadClips(string[] folders)
		{
			var clips = new List<AnimationClip>();
			foreach (string guid in AssetDatabase.FindAssets("t:AnimationClip", folders))
			{
				string path = AssetDatabase.GUIDToAssetPath(guid);
				var clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(path);
				if (clip != null) clips.Add(clip);
			}
			return clips;
		}

		private static AnimationClip PickClip(List<AnimationClip> clips, string token)
		{
			AnimationClip best = null;
			int bestLen = int.MaxValue;
			foreach (var c in clips)
			{
				string key = (c.name + "|" + AssetDatabase.GetAssetPath(c)).ToLowerInvariant();
				if (!key.Contains(token)) continue;
				int len = c.name.Length + AssetDatabase.GetAssetPath(c).Length;
				if (len < bestLen)
				{
					bestLen = len;
					best = c;
				}
			}
			return best;
		}

		// Renames instance bones to the contract and swaps in a temp Animator
		// with contract state names. Returns temp objects for cleanup.
		private static List<UnityEngine.Object> ApplyRfaProfile(GameObject instance, string[] clipFolders)
		{
			var trash = new List<UnityEngine.Object>();
			var animator = instance.GetComponentInChildren<Animator>();
			if (animator == null)
				throw new Exception("no Animator component on prefab (add one pointing at any controller)");
			var kidNames = new List<string>();
			foreach (Transform k in instance.transform) kidNames.Add(k.name);
			string animPath = animator.transform.name;
			for (var p = animator.transform.parent; p != null && p != instance.transform; p = p.parent)
				animPath = p.name + "/" + animPath;
			Debug.Log("SPARK-EXPORT struct: root=" + instance.name
				+ " kids=[" + string.Join(",", kidNames.ToArray()) + "]"
				+ " animatorAt=" + animPath);
			int renamed = 0;
			foreach (var t in instance.GetComponentsInChildren<Transform>(true))
			{
				string mapped;
				if (BoneMap.TryGetValue(t.name, out mapped))
				{
					t.name = mapped;
					renamed++;
				}
			}
			var clips = LoadClips(clipFolders);
			var ctrl = new AnimatorController();
			ctrl.name = "SPARK Temp";
			trash.Add(ctrl);
			ctrl.AddLayer("Base");
			var sm = ctrl.layers[0].stateMachine;
			int states = 0;
			foreach (var e in ClipMap)
			{
				var src = PickClip(clips, e.Token);
				if (src == null)
				{
					Debug.LogWarning("SPARK-EXPORT no source clip for state " + e.State
						+ " (token '" + e.Token + "') — state skipped, validator will report");
					continue;
				}
				var clone = UnityEngine.Object.Instantiate(src);
				clone.name = e.State;
				trash.Add(clone);
				int moved = RewriteClipBindings(clone, instance.transform);
				var cb = AnimationUtility.GetCurveBindings(clone);
				string p0 = cb.Length > 0 ? cb[0].path : "<none>";
				string p1 = cb.Length > 1 ? cb[1].path : "<none>";
				bool resolve0 = cb.Length > 0 && animator.transform.Find(cb[0].path) != null;
				bool resolveRoot = cb.Length > 0 && instance.transform.Find(cb[0].path) != null;
				Debug.Log("SPARK-EXPORT diag " + e.State + ": src=" + src.name
					+ " srcCurves=" + AnimationUtility.GetCurveBindings(src).Length
					+ " cloneCurves=" + cb.Length
					+ " len=" + clone.length.ToString("F3")
					+ " human=" + clone.isHumanMotion
					+ " p0=" + p0 + " p1=" + p1
					+ " resolveAnim=" + resolve0 + " resolveRoot=" + resolveRoot
					+ " moved=" + moved);
				var st = sm.AddState(e.State);
				st.motion = clone;
				st.speed = e.Speed;
				states++;
				Debug.Log("SPARK-EXPORT state " + e.State + " <- " + src.name);
			}
			if (states == 0)
				throw new Exception("no source clips matched in " + string.Join(";", clipFolders));
			animator.runtimeAnimatorController = ctrl;
			Debug.Log("SPARK-EXPORT remap: " + renamed + " bones, " + states + " states");
			return trash;
		}

		public static void Run()
		{
			string exportPath = Arg("-exportPath");
			string filter = Arg("-exportFilter");
			string one = Arg("-exportOne");
			string clipFoldersArg = Arg("-clipFolders");
			bool noRemap = HasFlag("-noRemap");
			string[] clipFolders = string.IsNullOrEmpty(clipFoldersArg)
				? DefaultClipFolders
				: clipFoldersArg.Split(new[] { ';' }, StringSplitOptions.RemoveEmptyEntries);
			if (string.IsNullOrEmpty(exportPath))
			{
				Debug.LogError("SPARK-EXPORT FAIL args Missing -exportPath <dir>");
				EditorApplication.Exit(2);
				return;
			}
			try
			{
				Directory.CreateDirectory(exportPath);
			}
			catch (Exception e)
			{
				Debug.LogError("SPARK-EXPORT FAIL args Cannot create export dir: " + OneLine(e.Message));
				EditorApplication.Exit(2);
				return;
			}

			var prefabs = new List<GameObject>();
			if (!string.IsNullOrEmpty(one))
			{
				var single = AssetDatabase.LoadAssetAtPath<GameObject>(one);
				if (single == null)
				{
					Debug.LogError("SPARK-EXPORT FAIL args Prefab not found: " + one);
					EditorApplication.Exit(2);
					return;
				}
				prefabs.Add(single);
			}
			else
			{
				if (!AssetDatabase.IsValidFolder(SourceFolder))
				{
					Debug.LogError("SPARK-EXPORT FAIL args Folder missing: " + SourceFolder
						+ " (create it and drop exported prefabs there)");
					EditorApplication.Exit(2);
					return;
				}
				foreach (string guid in AssetDatabase.FindAssets("t:Prefab", new[] { SourceFolder }))
				{
					var p = AssetDatabase.LoadAssetAtPath<GameObject>(AssetDatabase.GUIDToAssetPath(guid));
					if (p == null) continue;
					if (!string.IsNullOrEmpty(filter)
						&& p.name.IndexOf(filter, StringComparison.OrdinalIgnoreCase) < 0) continue;
					prefabs.Add(p);
				}
			}

			if (prefabs.Count == 0)
			{
				Debug.LogError("SPARK-EXPORT FAIL args No prefabs selected (empty folder or filter matched nothing)");
				EditorApplication.Exit(2);
				return;
			}

			int ok = 0, fail = 0;
			foreach (var prefab in prefabs)
			{
				try
				{
					EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
					var instance = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
					if (instance == null) throw new Exception("InstantiatePrefab returned null");
					instance.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
					var trash = noRemap
						? new List<UnityEngine.Object>()
						: ApplyRfaProfile(instance, clipFolders);
					var exporter = new GLTFSceneExporter(instance.transform, new ExportContext());
					exporter.SaveGLB(exportPath, prefab.name);
					UnityEngine.Object.DestroyImmediate(instance);
					foreach (var o in trash) UnityEngine.Object.DestroyImmediate(o);
					ok++;
					Debug.Log("SPARK-EXPORT OK " + Path.Combine(exportPath, prefab.name + ".glb"));
				}
				catch (Exception e)
				{
					fail++;
					Debug.LogError("SPARK-EXPORT FAIL " + prefab.name + " " + OneLine(e.Message));
				}
			}

			Debug.Log("SPARK-EXPORT DONE ok=" + ok + " fail=" + fail);
			EditorApplication.Exit(fail > 0 ? 1 : 0);
		}
	}
}
#endif
