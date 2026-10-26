# Configuring an optional vision model

> [!NOTE]
> **Archived · 2026-10-26.** This document is kept for historical reference.
> DeepSeek Harness v4.1 has native multimodal (image) input, so the
> `recognize_image` plugin this page configures is no longer installed. The
> instructions below no longer apply to a current setup.

`recognize_image` works out of the box with **local Windows OCR** (text
recognition) and **image metadata**. If you want the tool to also produce a
**semantic description** of the image (what objects/scene the image shows), you
can point it at any OpenAI-compatible chat-completions endpoint that accepts
`image_url` content (e.g. OpenAI, SiliconFlow/Qwen-VL, GLM-4V, and similar).

> The bundled DeepSeek chat-completions route is text-only, so vision support
> is an optional add-on — the tool never fails when it is not configured; it
> simply returns OCR + metadata and a `note` explaining the vision part is
> skipped.

## Plugin row configuration

In the profile patch that mounts the plugin (e.g. `cordis.patch.yml`):

```yaml
- insert:
    - id: image-recognition
      name: dsh-image-recognition
      config:
        ocrLanguage: auto
        visionBaseUrl: https://your-vision-endpoint.example.com/v1
        visionApiKeyEnv: VISION_API_KEY
        visionModel: qwen-vl-plus
```

| Key | Default | Meaning |
| --- | --- | --- |
| `ocrLanguage` | `auto` | BCP-47 tag for the Windows OCR engine; `auto` uses user-profile languages (falls back to `zh-Hans-CN`). |
| `ocrTimeoutMs` | `30000` | Timeout for the PowerShell OCR subprocess. |
| `maxImageBytes` | `8388608` | Byte cap when reading the image through the sandboxed fs. |
| `visionBaseUrl` | `""` | Base URL of an OpenAI-compatible API; the tool POSTs to `<baseUrl>/chat/completions`. Empty disables the vision path. |
| `visionApiKeyEnv` | `""` | Environment variable name holding the API key (read at call time). |
| `visionModel` | `""` | Vision model id, e.g. `qwen-vl-plus`. Empty disables the vision path. |
| `visionTimeoutMs` | `60000` | Timeout for the vision API request. |

## Environment variable

When `visionApiKeyEnv` is set (e.g. `VISION_API_KEY`), make sure the variable
exists in the environment of the DeepSeek Harness process:

```powershell
$env:VISION_API_KEY = "sk-..."
```

## Verification

After configuring, run:

```powershell
node --test test/
```

or simply ask the agent to call `recognize_image` on an image and confirm the
result contains a `<vision-description>` block.
