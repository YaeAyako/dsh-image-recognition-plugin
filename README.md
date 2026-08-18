# dsh-image-recognition

> Image recognition plugin for **DeepSeek Harness** — gives the agent a
> `recognize_image` tool that extracts text and metadata from images with local
> Windows OCR, and can optionally produce a semantic description via any
> OpenAI-compatible vision model.

[简体中文](./README.zh-CN.md) · [Changelog](./CHANGELOG.md) · [License](./LICENSE)

## Features

- **Local Windows OCR** — extracts visible text from images using the built-in
  WinRT `Windows.Media.Ocr` engine (via Windows PowerShell 5.1), with automatic
  language detection (e.g. `zh-Hans-CN`).
- **Image metadata** — dimensions, format, and byte size via `System.Drawing`.
- **Optional vision model** — when configured, sends the image to any
  OpenAI-compatible `/chat/completions` endpoint and returns a semantic
  description or an answer to a prompt.
- **Sandbox-aware** — resolves files through the harness `ctx.fs` service,
  honoring the session working directory, read caps, and observation events.
- **Hot-reloadable** — mounts through the profile patch layer with HMR; no
  restart required.

## Requirements

- Windows 10/11 with a Windows OCR language pack (Chinese OCR ships with
  `zh-Hans-CN` on zh-CN systems; other languages follow user profile settings).
- Windows PowerShell 5.1 (`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`).
- Node.js >= 22 (for tests).
- A running DeepSeek Harness `web` profile.

## Installation

1. Put the plugin source anywhere, e.g. `plugins/dsh-image-recognition/`
   (the in-package `node_modules/@deepseek-ai/*` junctions resolve the harness
   peer dependencies; on a fresh clone, run `pnpm install` instead).
2. Make the package resolvable by the profile loader — add a junction in the
   profile module mirror:

   ```powershell
   New-Item -ItemType Junction `
     -Path "$env:USERPROFILE\.dsh\profiles\node_modules\dsh-image-recognition" `
     -Target "<abs-path-to-plugin>"
   ```

3. Mount it via the profile patch layer (HMR applies it live):

   ```yaml
   # ~/.dsh/profiles/web/cordis.patch.yml
   - insert:
       - id: image-recognition
         name: dsh-image-recognition
         config:
           ocrLanguage: auto
   ```

Verify the plugin is active through the plugin inventory RPC:

```powershell
$body = @{ type = "client-request"; rpcId = [guid]::NewGuid().ToString();
           method = "pluginInventory/list"; payload = @{ args = @{} } } |
        ConvertTo-Json -Depth 6
Invoke-RestMethod -Uri "http://127.0.0.1:3080/api/pluginInventory/list" `
  -Method Post -ContentType "application/json" -Body $body
# -> include:image-recognition / moduleName: dsh-image-recognition / fiberPhase: active
```

## Usage

The agent can call the tool on any image path (PNG/JPEG/WebP/GIF/BMP):

```
recognize_image(image_path, prompt?)
```

- `image_path` — path to the image, resolved by the filesystem backend
  (relative paths use the session working directory).
- `prompt` — optional question/instruction for the vision model; defaults to
  describing the image in detail including visible text.

The result envelope includes `<size>`, `<ocr-language>`, `<ocr-text>`,
and — when a vision model is configured — `<vision-description>`.

### Example

```
recognize_image({ image_path: "screenshots/error.png" })
```

```
<path>C:\...\screenshots\error.png</path>
<type>image</type>
<size>1920x1080 px, image/png, 482031 bytes</size>
<ocr-language>zh-Hans-CN</ocr-language>
<ocr-text>
应用程序错误
无法启动服务：端口 3080 已被占用
</ocr-text>
```

## Optional vision model

See [docs/vision-model.md](./docs/vision-model.md) for the full configuration
guide. In short, add `visionBaseUrl`, `visionApiKeyEnv`, and `visionModel` to
the plugin config:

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

The suite covers the plugin shape, tool registration, and the full execute
pipeline (fs resolution → temp file → Windows OCR → result → render).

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
