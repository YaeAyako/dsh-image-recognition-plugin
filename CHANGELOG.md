# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Archived] - 2026-10-26

### Changed

- **Project archived.** DeepSeek Harness v4.1 ships native multimodal (image)
  input, so the agent can read images directly and this OCR/vision plugin is
  redundant. The source is kept at `archive/dsh-image-recognition/` for
  historical reference only.

### Removed

- Uninstalled from the DSH `desktop` and `web` profiles:
  - the `image-recognition` row was removed from each profile's
    `cordis.patch.yml`;
  - the `~/.dsh/profiles/node_modules/dsh-image-recognition` module-mirror
    junction was deleted.

## [Unreleased]

## [0.1.0] - 2026-08-14

### Added

- `recognize_image` tool for the DeepSeek Harness agent:
  - Local Windows OCR (WinRT `Windows.Media.Ocr` via Windows PowerShell 5.1)
    with automatic language detection (e.g. `zh-Hans-CN`).
  - Image metadata extraction (dimensions, format, byte size) via
    `System.Drawing`.
  - Optional semantic description through a configurable OpenAI-compatible
    vision endpoint (`visionBaseUrl` / `visionApiKeyEnv` / `visionModel`).
- Sandbox-aware file resolution through the harness `ctx.fs` service
  (session cwd, read caps, `fs/observed` events).
- Model-facing result envelope rendered as text blocks
  (`<path>`, `<size>`, `<ocr-text>`, `<vision-description>`, ...).
- System-prompt guidance section (`tool:recognize-image`).
- Node test suite (`node --test test/`) covering plugin shape, tool
  registration, and the full execute pipeline.
- README (English) and README.zh-CN (简体中文).
