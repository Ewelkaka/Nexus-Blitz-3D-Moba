// One-time import configuration for the D27.2 environment data bundle.
// Run: Unity -batchmode -projectPath . -executeMethod EnvironmentImportSetup.Run
// Height/splat textures are DATA (heights/weights), not color images:
// linear (no sRGB), uncompressed, non-power-of-two preserved, readable
// heightmap for CPU sampling. Layer albedos are normal sRGB color maps.
using UnityEditor;
using UnityEngine;

public static class EnvironmentImportSetup
{
    public static void Run()
    {
        ConfigureDataTexture("Assets/Resources/Env/heightmap.png", readable: true, maxSize: 1024);
        ConfigureDataTexture("Assets/Resources/Env/splat.png", readable: false, maxSize: 1024);
        ConfigureDataTexture("Assets/Resources/Env/splat-moss.png", readable: false, maxSize: 1024);
        foreach (var layer in new[] { "grass", "dirt", "rock", "sand", "moss" })
        {
            ConfigureLayerTexture($"Assets/Resources/Env/layers/layer-{layer}.png");
        }
        AssetDatabase.Refresh();
        Debug.Log("ENVIMPORT done");
        EditorApplication.Exit(0);
    }

    private static void ConfigureDataTexture(string path, bool readable, int maxSize)
    {
        var imp = AssetImporter.GetAtPath(path) as TextureImporter;
        if (imp == null) { Debug.LogError($"ENVIMPORT missing {path}"); return; }
        imp.textureType = TextureImporterType.Default;
        imp.sRGBTexture = false;
        imp.isReadable = readable;
        imp.npotScale = TextureImporterNPOTScale.None;
        imp.textureCompression = TextureImporterCompression.Uncompressed;
        imp.filterMode = FilterMode.Bilinear;
        imp.wrapMode = TextureWrapMode.Repeat;
        imp.maxTextureSize = maxSize;
        imp.mipmapEnabled = true;
        imp.SaveAndReimport();
        Debug.Log($"ENVIMPORT data {path}");
    }

    private static void ConfigureLayerTexture(string path)
    {
        var imp = AssetImporter.GetAtPath(path) as TextureImporter;
        if (imp == null) { Debug.LogError($"ENVIMPORT missing {path}"); return; }
        imp.textureType = TextureImporterType.Default;
        imp.sRGBTexture = true;
        imp.isReadable = false;
        imp.npotScale = TextureImporterNPOTScale.None;
        imp.textureCompression = TextureImporterCompression.CompressedHQ;
        imp.filterMode = FilterMode.Trilinear;
        imp.wrapMode = TextureWrapMode.Repeat;
        imp.maxTextureSize = 512;
        imp.mipmapEnabled = true;
        imp.SaveAndReimport();
        Debug.Log($"ENVIMPORT layer {path}");
    }
}
