// Aether/TerrainSplat — Built-in RP surface shader for the D27.2 terrain.
// Blends 5 tileable layer albedos (grass/dirt/rock/sand/moss) by splat
// weights (RGBA splat.png + grayscale splat-moss.png), over a subtle macro
// tint from the lane bake (ground-stageA). Detail tiling is world-space:
// detailUV = worldPos.xz / _TileWorld, so texel density is uniform and
// independent of mesh UV layout. Lighting/fog/shadows come from the
// standard surface pipeline (receives shadows, fog included).
Shader "Aether/TerrainSplat"
{
    Properties
    {
        _SplatMap ("Splat (RGBA: grass,dirt,rock,sand)", 2D) = "white" {}
        _MossMap ("Moss weight", 2D) = "black" {}
        _MacroMap ("Macro bake tint", 2D) = "white" {}
        _GrassTex ("Grass", 2D) = "white" {}
        _DirtTex ("Dirt", 2D) = "white" {}
        _RockTex ("Rock", 2D) = "white" {}
        _SandTex ("Sand", 2D) = "white" {}
        _MossTex ("Moss", 2D) = "white" {}
        _TileWorld ("Detail tile world size", Float) = 140
        _MacroStrength ("Macro tint strength", Range(0,1)) = 0.55
        _Color ("Tint", Color) = (1,1,1,1)
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" }
        LOD 200

        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows
        #pragma target 3.0

        sampler2D _SplatMap;
        sampler2D _MossMap;
        sampler2D _MacroMap;
        sampler2D _GrassTex;
        sampler2D _DirtTex;
        sampler2D _RockTex;
        sampler2D _SandTex;
        sampler2D _MossTex;
        float _TileWorld;
        float _MacroStrength;
        fixed4 _Color;

        struct Input
        {
            float2 uv_SplatMap;
            float3 worldPos;
        };

        // Per-layer UV rotation helper (declared at file scope: HLSL has no
        // nested functions).
        float2 rotUv(float2 uv, float a)
        {
            float c = cos(a); float s = sin(a);
            return float2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);
        }

        void surf(Input IN, inout SurfaceOutputStandard o)
        {
            float2 suv = IN.uv_SplatMap;
            float2 duv = IN.worldPos.xz / max(_TileWorld, 1.0);
            // Anti-repetition (D27.4): per-layer UV scale + rotation so the
            // five tiling sets never line up, plus a cheap world-space
            // brightness variation that breaks the 140u period.

            half4 splat = tex2D(_SplatMap, suv);
            half mossW = tex2D(_MossMap, suv).r;

            half3 grass = tex2D(_GrassTex, rotUv(duv * 1.00, 0.0)).rgb;
            half3 dirt  = tex2D(_DirtTex,  rotUv(duv * 0.83, 0.6)).rgb;
            half3 rock  = tex2D(_RockTex,  rotUv(duv * 1.17, 2.1)).rgb;
            half3 sand  = tex2D(_SandTex,  rotUv(duv * 0.91, 3.9)).rgb;
            half3 moss  = tex2D(_MossTex,  rotUv(duv * 1.31, 5.2)).rgb;
            half variation = 0.92 + 0.08 * sin(IN.worldPos.x * 0.013 + sin(IN.worldPos.z * 0.017) * 2.0)
                           + 0.04 * sin(IN.worldPos.z * 0.031 + 1.3);
            grass *= variation; dirt *= variation; rock *= variation; sand *= variation; moss *= variation;

            half total = splat.r + splat.g + splat.b + splat.a + mossW;
            half3 albedo = grass * splat.r + dirt * splat.g + rock * splat.b
                         + sand * splat.a + moss * mossW;
            albedo /= max(total, 1e-4);

            // Macro bake: keep lane/pad/pit readability as a normalized tint
            // (color direction preserved, luminance compressed).
            half3 macro = tex2D(_MacroMap, suv).rgb;
            half lum = dot(macro, half3(0.299, 0.587, 0.114));
            half3 macroTint = macro / max(lum, 1e-3);
            half macroMix = clamp(lum * 2.4, 0.45, 1.0);
            half3 tinted = albedo * lerp(half3(1, 1, 1), macroTint * macroMix, _MacroStrength);

            o.Albedo = tinted * _Color.rgb;
            o.Metallic = 0.0;
            o.Smoothness = 0.12;
        }
        ENDCG

        // (no custom shadow caster needed: terrain casts onto itself via
        // the default depth material generated for surface shaders)
    }
    FallBack "Diffuse"
}
