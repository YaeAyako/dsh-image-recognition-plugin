# dsh-image-recognition 识图插件

> [!WARNING]
> **已归档 · 2026-10-26 —— 不再维护。**
>
> DeepSeek Harness 现已运行 **v4.1 模型，具备原生多模态（图像）输入能力**：
> Agent 可以直接看图和理解图片，因此独立的 OCR/视觉插件已无必要。本插件已从
> 本机 DSH 的 `desktop` 与 `web` 两个 profile 中**卸载**，模块镜像 junction
> 也已删除。此处源码仅作历史存档保留。
>
> 上游仓库：[YaeAyako/dsh-image-recognition-plugin](https://github.com/YaeAyako/dsh-image-recognition-plugin)

> **DeepSeek Harness** 的识图能力插件 —— 为 Agent 提供 `recognize_image` 工具，
> 通过本地 Windows OCR 提取图片中的文字与元数据，并可选用任意 OpenAI 兼容的
> 视觉大模型生成语义描述。

[English](./README.md) · [更新日志](./CHANGELOG.md) · [许可证](./LICENSE)

## 为什么归档

- **DeepSeek Harness v4.1** 已内置**原生多模态（图像）输入**。Agent 可以通过
  模型直接"看"图，插件存在的意义——把图片转成文本喂给纯文本模型——随之消失。
- 当模型路由本身支持图像后，该工具与内置的 `read_image` 能力重复。
- 归档日期：**2026-10-26**。此后不再新增功能或修复；保留的只是历史快照
  （v0.1.0 + "fix some bugs" 提交）。

## 归档状态

| 项目 | 状态 |
| --- | --- |
| `recognize_image` 工具 | 已移除（插件已卸载） |
| `~/.dsh/profiles/desktop/cordis.patch.yml` | 已删除 `image-recognition` 行 |
| `~/.dsh/profiles/web/cordis.patch.yml` | 已删除 `image-recognition` 行 |
| `~/.dsh/profiles/node_modules/dsh-image-recognition` | junction 已删除 |
| 源码位置 | `archive/dsh-image-recognition/` |
| 上游仓库 | <https://github.com/YaeAyako/dsh-image-recognition-plugin> |

> 如果运行中的 DSH 实例在当前会话里仍列出 `recognize_image`，刷新页面或重启
> 应用即可：配置文件与模块链接均已删除，下次启动不会再加载该插件。

### 恢复使用（可选）

仅在确需旧的文字提取能力时：

1. 重新建立模块镜像 junction：
   ```powershell
   New-Item -ItemType Junction `
     -Path "$env:USERPROFILE\.dsh\profiles\node_modules\dsh-image-recognition" `
     -Target "<绝对路径>\archive\dsh-image-recognition"
   ```
2. 在 profile 补丁中重新加入插件行（`~/.dsh/profiles/<profile>/cordis.patch.yml`）：
   ```yaml
   - insert:
       - id: image-recognition
         name: dsh-image-recognition
         config:
           ocrLanguage: auto
   ```
3. 刷新 GUI（或重启应用），通过插件清单 RPC 确认已激活。

## 功能特性（历史）

- **本地 Windows OCR** —— 调用系统内置的 WinRT `Windows.Media.Ocr` 引擎
  （经 Windows PowerShell 5.1），自动检测语言（如 `zh-Hans-CN`），提取图片中的可见文字。
- **图片元数据** —— 通过 `System.Drawing` 读取尺寸、格式与字节数。
- **可选视觉大模型** —— 配置后可将图片发送到任意 OpenAI 兼容的
  `/chat/completions` 端点，返回语义描述或对 `prompt` 的回答。
- **沙箱感知** —— 通过 Harness 的 `ctx.fs` 服务解析文件，遵守会话工作目录、
  读取上限与观察事件。
- **热加载** —— 通过 profile 补丁层挂载，HMR 即时生效。

## 环境要求（历史）

- Windows 10/11，并安装 Windows OCR 语言包（中文系统自带 `zh-Hans-CN`）。
- Windows PowerShell 5.1。
- Node.js >= 22（用于运行测试）。
- 正在运行的 DeepSeek Harness profile。

## 安装（历史）

插件通过本地方式安装、无需发布到 registry：源码位于
`plugins/dsh-image-recognition/`，在 `~/.dsh/profiles/node_modules/` 建立
junction 使包名可解析，再在 profile 的 `cordis.patch.yml` 中加一行，由 HMR 挂载。

```yaml
# ~/.dsh/profiles/web/cordis.patch.yml
- insert:
    - id: image-recognition
      name: dsh-image-recognition
      config:
        ocrLanguage: auto
```

## 使用方法（历史）

```
recognize_image(image_path, prompt?)
```

- `image_path` —— 图片路径（PNG/JPEG/WebP/GIF/BMP），由文件系统后端解析。
- `prompt` —— 可选，传给视觉模型的问题/指令。

返回结果包含 `<size>`、`<ocr-language>`、`<ocr-text>`；配置视觉模型后还会
包含 `<vision-description>`。

## 可选视觉大模型（历史）

完整配置指南见 [docs/vision-model.md](./docs/vision-model.md)。

```yaml
config:
  ocrLanguage: auto
  visionBaseUrl: https://your-vision-endpoint.example.com/v1
  visionApiKeyEnv: VISION_API_KEY
  visionModel: qwen-vl-plus
```

## 开发

```powershell
node --test test/
```

## 项目结构

```
dsh-image-recognition/
├── lib/
│   └── index.js          # Cordis 插件：注册 recognize_image
├── test/
│   ├── execute.test.mjs  # node:test 测试套件
│   └── fixtures/
│       └── sample.png    # OCR 测试图片
├── docs/
│   └── vision-model.md   # 可选视觉端点配置文档
├── package.json
├── README.md             # English
├── README.zh-CN.md       # 简体中文
├── CHANGELOG.md
├── LICENSE               # MIT
└── .gitignore
```

## 许可证

[MIT](./LICENSE)
