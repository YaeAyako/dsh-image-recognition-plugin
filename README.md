# dsh-image-recognition

> [!WARNING]
> **Archived · 2026-10-26 — no longer maintained.**
>
> DeepSeek Harness now runs on the **v4.1 model with native multimodal input**:
> the agent can read and understand images directly, so a separate OCR/vision
> plugin is redundant. This plugin has been **uninstalled** from the local DSH
> profiles (`desktop` and `web`) and its module-mirror junction was removed.
> The source is kept here for historical reference only.
>
> Upstream repository: [YaeAyako/dsh-image-recognition-plugin](https://github.com/YaeAyako/dsh-image-recognition-plugin)

> Image recognition plugin for **DeepSeek Harness** — gives the agent a
> `recognize_image` tool that extracts text and metadata from images with local
> Windows OCR, and can optionally produce a semantic description via any
> OpenAI-compatible vision model.

[简体中文](./README.zh-CN.md) · [Changelog](./CHANGELOG.md) · [License](./LICENSE)

## Why it was archived

- **DeepSeek Harness v4.1** ships **native multimodal (image) input**. The agent
  can "see" images directly through the model, so the plugin's reason to exist —
  turning images into text for a text-only model — disappeared.
- The tool also duplicated capability with the built-in `read_image` tool once
  the running model route accepts images.
- Archived on **2026-10-26**. No further features or fixes will be made here;
  the copy that remains is a historical snapshot (v0.1.0 + the "fix some bugs"
  commit).

## Archive status

| Item | State |
| --- | --- |
| `recognize_image` tool | Removed (plugin unmounted) |
| `~/.dsh/profiles/desktop/cordis.patch.yml` | `image-recognition` row removed |
| `~/.dsh/profiles/web/cordis.patch.yml` | `image-recognition` row removed |
| `~/.dsh/profiles/node_modules/dsh-image-recognition` | junction deleted |
| Source location | `archive/dsh-image-recognition/` |
| Upstream repo | <https://github.com/YaeAyako/dsh-image-recognition-plugin> |

> If a running DSH instance still lists `recognize_image` in the current
> session, refresh the page or restart the app: the configuration and module
> link are already gone, so the next start will not load the plugin.

### Restoring (optional)

Only if you deliberately need the old text-extraction behaviour:

1. Create the module-mirror junction again:
   ```powershell
   New-Item -ItemType Junction `
     -Path "$env:USERPROFILE\.dsh\profiles\node_modules\dsh-image-recognition" `
     -Target "<abs-path-to>\archive\dsh-image-recognition"
   ```
2. Re-add the row to the profile patch (`~/.dsh/profiles/<profile>/cordis.patch.yml`):
   ```yaml
   - insert:
       - id: image-recognition
         name: dsh-image-recognition
         config:
           ocrLanguage: auto
   ```
3. Refresh the GUI (or restart the app) and confirm via the plugin inventory RPC.

## Features (historical)

- **Local Windows OCR** — extracts visible text from images using the built-in
  WinRT `Windows.Media.Ocr` engine (via Windows PowerShell 5.1), with automatic
  language detection (e.g. `zh-Hans-CN`).
- **Image metadata** — dimensions, format, and byte size via `System.Drawing`.
- **Optional vision model** — when configured, sends the image to any
  OpenAI-compatible `/chat/completions` endpoint and returns a semantic
  description or an answer to a prompt.
- **Sandbox-aware** — resolves files through the harness `ctx.fs` service,
  honoring the session working directory, read caps, and observation events.
- **Hot-reloadable** — mounted through the profile patch layer with HMR.

## Requirements (historical)

- Windows 10/11 with a Windows OCR language pack (Chinese OCR ships with
  `zh-Hans-CN` on zh-CN systems).
- Windows PowerShell 5.1.
- Node.js >= 22 (for tests).
- A running DeepSeek Harness profile.

## Installation (historical)

The plugin was installed without a registry: the source lived in
`plugins/dsh-image-recognition/`, a junction in
`~/.dsh/profiles/node_modules/` made the package name resolvable, and a row in
the profile's `cordis.patch.yml` mounted it via HMR.

```yaml
# ~/.dsh/profiles/web/cordis.patch.yml
- insert:
    - id: image-recognition
      name: dsh-image-recognition
      config:
        ocrLanguage: auto
```

## Usage (historical)

```
recognize_image(image_path, prompt?)
```

- `image_path` — path to the image (PNG/JPEG/WebP/GIF/BMP), resolved by the
  filesystem backend.
- `prompt` — optional question/instruction for the vision model.

Result envelope: `<size>`, `<ocr-language>`, `<ocr-text>`, and — when a vision
model was configured — `<vision-description>`.

## Optional vision model (historical)

See [docs/vision-model.md](./docs/vision-model.md).

```yaml
config:
  ocrLanguage: auto
  visionBaseUrl: https://your-vision-endpoint.example.com/v1
  visionApiKeyEnv: VISION_API_KEY
  visionModel: qwen-vl-plus
```

## Development

```powershell
node --test test/
```

## Project layout

```
dsh-image-recognition/
├── lib/
│   └── index.js          # Cordis plugin: registers recognize_image
├── test/
│   ├── execute.test.mjs  # node:test suite
│   └── fixtures/
│       └── sample.png    # OCR test image
├── docs/
│   └── vision-model.md   # optional vision endpoint configuration
├── package.json
├── README.md             # English
├── README.zh-CN.md       # 简体中文
├── CHANGELOG.md
├── LICENSE               # MIT
└── .gitignore
```

## License

[MIT](./LICENSE)
