# licensed/ — staging inbox for unverified art drops (Stage D13)

This directory is GITIGNORED (except this README). Drop raw downloads
here; NOTHING under `licensed/` is used by the game directly. Files
move to public or private locations ONLY through the runbook
(`docs/CHARACTER_IMPORT_RUNBOOK.md`) after license + integrity checks.

## Required drop for Ignis (Elf Mage)

```
licensed/
  ignis-elf-mage/
    SOURCE.txt              — download URL, author, date, downloader name
    LICENSE.txt             — full license text AS SHOWN at download time
                              (screenshot + copied text; CC0 expected)
    source/                 — ORIGINAL download, byte-identical, untouched
      scene.glb             — the model (expect ~5–30 MB, GLB PBR)
      textures/             — if shipped separately (else embedded in GLB)
    working/                — runbook working copies (rigged/converted output)
```

Rules: never edit `source/` (all work happens on copies in
`working/`); never commit this directory; never reference these
paths from game code (integration copies go to public or private
art locations with manifest entries + SHA-256).
