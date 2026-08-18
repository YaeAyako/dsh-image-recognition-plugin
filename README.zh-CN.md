# dsh-image-recognition 识图插件

> **DeepSeek Harness** 的识图能力插件 —— 为 Agent 提供 `recognize_image` 工具，
> 通过本地 Windows OCR 提取图片中的文字与元数据，并可选用任意 OpenAI 兼容的
> 视觉大模型生成语义描述。

[English](./README.md) · [更新日志](./CHANGELOG.md) · [许可证](./LICENSE)

## 功能特性

- **本地 Windows OCR** —— 调用系统内置的 WinRT `Windows.Media.Ocr` 引擎
  （经 Windows PowerShell 5.1），自动检测语言（如 `zh-Hans-CN`），提取图片中的可见文字。
- **图片元数据** —— 通过 `System.Drawing` 读取尺寸、格式与字节数。
- **可选视觉大模型** —— 配置后可将图片发送到任意 OpenAI 兼容的
  `/chat/completions` 端点，返回语义描述或对 `prompt` 的回答。
- **沙箱感知** —— 通过 Harness 的 `ctx.fs` 服务解析文件，遵守会话工作目录、
  读取上限与观察事件。
- **热加载** —— 通过 profile 补丁层挂载，HMR 即时生效，无需重启。

## 环境要求

- Windows 10/11，并安装 Windows OCR 语言包（中文系统自带 `zh-Hans-CN`；
  其他语言跟随用户语言设置）。
- Windows PowerShell 5.1（`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`）。
- Node.js >= 22（用于运行测试）。
- 正在运行的 DeepSeek Harness `web` profile。

## 安装

1. 将插件源码放到任意位置，例如 `plugins/dsh-image-recognition/`
   （包内 `node_modules/@deepseek-ai/*` junction 用于解析 Harness 的
   peer 依赖；全新克隆时请改用 `pnpm install`）。
2. 让 profile 加载器能解析该包 —— 在 profile 模块镜像中建立 junction：

   ```powershell
   New-Item -ItemType Junction `
     -Path "$env:USERPROFILE\.dsh\profiles\node_modules\dsh-image-recognition" `
     -Target "<插件绝对路径>"
   ```

3. 通过 profile 补丁层挂载（HMR 即时生效）：

   ```yaml
   # ~/.dsh/profiles/web/cordis.patch.yml
   - insert:
       - id: image-recognition
         name: dsh-image-recognition
         config:
           ocrLanguage: auto
   ```

通过插件清单 RPC 验证插件已激活：

```powershell
$body = @{ type = "client-request"; rpcId = [guid]::NewGuid().ToString();
           method = "pluginInventory/list"; payload = @{ args = @{} } } |
        ConvertTo-Json -Depth 6
Invoke-RestMethod -Uri "http://127.0.0.1:3080/api/pluginInventory/list" `
  -Method Post -ContentType "application/json" -Body $body
# -> include:image-recognition / moduleName: dsh-image-recognition / fiberPhase: active
```

## 使用方法

Agent 可对任意图片路径（PNG/JPEG/WebP/GIF/BMP）调用该工具：

```
recognize_image(image_path, prompt?)
```

- `image_path` —— 图片路径，由文件系统后端解析（相对路径基于会话工作目录）。
- `prompt` —— 可选，传给视觉模型的问题/指令；默认为详细描述图片（含可见文字）。

返回结果包含 `<size>`、`<ocr-language>`、`<ocr-text>`，
配置视觉模型后还会包含 `<vision-description>`。

### 示例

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

## 可选视觉大模型

完整配置指南见 [docs/vision-model.md](./docs/vision-model.md)。
简单来说，在插件 `config` 中补充 `visionBaseUrl`、`visionApiKeyEnv` 与 `visionModel` 即可：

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

测试套件覆盖插件形态、工具注册，以及完整执行链路
（fs 解析 → 临时文件 → Windows OCR → 结果 → 渲染）。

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
