# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
