import z from "@deepseek-ai/schemastery";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";

//#region constants
/** Stable Cordis plugin name used by loader diagnostics. */
const name = "image-recognition";
/** Services required by this plugin. */
const inject = ["tools", "fs", "systemPrompt"];
/** Image extensions accepted by the tool, mapped to their media types. */
const IMAGE_EXTENSIONS = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif",
	".bmp": "image/bmp"
};
/** Default byte cap for images read through the sandboxed fs (8 MiB). */
const DEFAULT_MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** Default OCR subprocess timeout (ms). */
const DEFAULT_OCR_TIMEOUT_MS = 30000;
/** Default external vision-LLM timeout (ms). */
const DEFAULT_VISION_TIMEOUT_MS = 60000;
/** Windows PowerShell 5.1 (the only host with WinRT OCR); pwsh 7 cannot load WinRT types. */
const POWERSHELL_5_1 = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
/** How many recognized lines the model-facing envelope shows before truncation. */
const OCR_LINE_CAP = 200;
//#endregion

/**
 * The Windows OCR + metadata script. Runs under Windows PowerShell 5.1,
 * loads WinRT OCR types with the standard AsTask bridging, extracts text
 * lines from the image, and reports dimensions/format via System.Drawing.
 * Output is a single compact JSON object on stdout.
 *
 * Note: PowerShell backtick characters (generic-type notation `` `1 ``, the
 * newline escape `` `n ``) are escaped as `` \` `` in this JS template so the
 * emitted script contains the real single backtick.
 */
const OCR_SCRIPT = `
param(
    [Parameter(Mandatory = $true)][string]$ImagePath,
    [string]$Language = ''
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$out = [ordered]@{}
try {
    Add-Type -AssemblyName System.Drawing
    $img = [System.Drawing.Image]::FromFile($ImagePath)
    $out.width = $img.Width
    $out.height = $img.Height
    $out.rawFormat = $img.RawFormat.ToString()
    $img.Dispose()

    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
    [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
    [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime] | Out-Null
    [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics, ContentType = WindowsRuntime] | Out-Null
    [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null
    [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime] | Out-Null

    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
            $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
            $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
        })[0]
    function Await($WinRtTask, $ResultType) {
        $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
        $netTask = $asTask.Invoke($null, @($WinRtTask))
        $netTask.Wait(-1) | Out-Null
        return $netTask.Result
    }

    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($ImagePath)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])

    if ($Language -ne '') {
        $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language $Language))
    } else {
        $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    }
    if ($null -eq $engine) {
        $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language 'zh-Hans-CN'))
    }
    if ($null -eq $engine) { throw 'No OCR engine available (install a language pack)' }

    $out.ocrLanguage = $engine.RecognizerLanguage.LanguageTag
    $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $out.lines = @($result.Lines | ForEach-Object { $_.Text })
    $out.text = ($out.lines -join "\`n")
    $stream.Dispose()
} catch {
    $out.error = $_.Exception.Message
}
$out | ConvertTo-Json -Compress -Depth 4
`;

/** Plugin config: OCR language plus an optional external vision-LLM endpoint. */
const Config = z.object({
	ocrLanguage: z.string().default("auto"),
	ocrTimeoutMs: z.number().default(DEFAULT_OCR_TIMEOUT_MS),
	maxImageBytes: z.number().default(DEFAULT_MAX_IMAGE_BYTES),
	visionBaseUrl: z.string().default(""),
	visionApiKeyEnv: z.string().default(""),
	visionModel: z.string().default(""),
	visionTimeoutMs: z.number().default(DEFAULT_VISION_TIMEOUT_MS)
});

/**
 * Map a model-supplied path to its declared media type by extension.
 * @param filePath - the raw `image_path` argument.
 * @returns the media type, or undefined when the path does not claim a supported image.
 */
function imageMediaTypeForPath(filePath) {
	return IMAGE_EXTENSIONS[extname(filePath).toLowerCase()];
}

/** Resolve the Windows PowerShell 5.1 executable (fall back to PATH if missing). */
function resolvePowershell() {
	return POWERSHELL_5_1;
}

/**
 * Run the OCR script against a temp copy of the image.
 * @param scriptPath - absolute path of the .ps1 file (already written).
 * @param imagePath - absolute path of the temp image file.
 * @param language - 'auto' or a BCP-47 tag.
 * @param signal - abort signal.
 * @param timeoutMs - subprocess timeout.
 * @returns the parsed JSON result from the script.
 */
async function runOcr(scriptPath, imagePath, language, signal, timeoutMs) {
	const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath, "-ImagePath", imagePath];
	if (language !== "auto" && language !== "") args.push("-Language", language);
	const stdout = await new Promise((resolve, reject) => {
		execFile(resolvePowershell(), args, {
			timeout: timeoutMs,
			maxBuffer: 4 * 1024 * 1024,
			windowsHide: true,
			signal
		}, (error, out) => {
			if (error) {
				const detail = error.stderr != null && String(error.stderr).trim().length > 0 ? String(error.stderr).trim() : error.message;
				reject(new Error(`Windows OCR failed: ${detail}`));
				return;
			}
			resolve(out);
		});
	});
	let parsed;
	try {
		parsed = JSON.parse(stdout);
	} catch (error) {
		throw new Error(`Windows OCR produced invalid output: ${stdout.slice(0, 200)}`);
	}
	if (parsed.error !== undefined) throw new Error(`Windows OCR failed: ${parsed.error}`);
	return parsed;
}

/**
 * Optional semantic description via an OpenAI-compatible chat-completions
 * endpoint that accepts image_url content (base64 data URI).
 * @param data - raw image bytes.
 * @param mediaType - image media type.
 * @param prompt - the user's question or the default description request.
 * @param config - vision endpoint config.
 * @param signal - abort signal.
 * @returns { text, note } — the model's answer and/or an explanatory note.
 */
async function runVision(data, mediaType, prompt, config, signal) {
	const baseUrl = config.visionBaseUrl.replace(/\/+$/, "");
	if (baseUrl.length === 0) return { text: null, note: "vision model not configured (set visionBaseUrl / visionApiKeyEnv / visionModel)" };
	const apiKey = config.visionApiKeyEnv !== "" ? process.env[config.visionApiKeyEnv] : undefined;
	if (config.visionApiKeyEnv !== "" && apiKey === undefined) return { text: null, note: `vision API key missing: env ${config.visionApiKeyEnv} is not set` };
	const endpoint = baseUrl.endsWith("/chat/completions") ? baseUrl : `${baseUrl}/chat/completions`;
	const base64 = Buffer.from(data).toString("base64");
	const controller = new AbortController();
	const onAbort = () => controller.abort();
	signal?.addEventListener("abort", onAbort, { once: true });
	try {
		const response = await fetch(endpoint, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				...(apiKey !== undefined ? { Authorization: `Bearer ${apiKey}` } : {})
			},
			body: JSON.stringify({
				model: config.visionModel,
				messages: [{
					role: "user",
					content: [
						{ type: "text", text: prompt },
						{ type: "image_url", image_url: { url: `data:${mediaType};base64,${base64}` } }
					]
				}],
				max_tokens: 1024
			}),
			signal: controller.signal
		});
		if (!response.ok) {
			const body = (await response.text().catch(() => "")).slice(0, 300);
			return { text: null, note: `vision API error ${response.status}: ${body}` };
		}
		const json = await response.json();
		const text = json?.choices?.[0]?.message?.content;
		return {
			text: typeof text === "string" && text.trim().length > 0 ? text.trim() : null,
			note: text === undefined ? "vision API returned no content" : null
		};
	} catch (error) {
		return { text: null, note: `vision API call failed: ${error.message}` };
	} finally {
		signal?.removeEventListener("abort", onAbort);
	}
}

/** Render the recognition result as model-facing text blocks. */
function renderResult(value) {
	const lines = [];
	lines.push(`<path>${value.path}</path>`);
	lines.push(`<type>image</type>`);
	lines.push(`<size>${value.width}x${value.height} px, ${value.mediaType}, ${value.bytes} bytes</size>`);
	if (value.ocrLanguage !== null) lines.push(`<ocr-language>${value.ocrLanguage}</ocr-language>`);
	if (value.ocrText !== null) {
		lines.push("<ocr-text>");
		lines.push(value.ocrText);
		lines.push("</ocr-text>");
	} else if (value.ocrError !== null) {
		lines.push(`<ocr-error>${value.ocrError}</ocr-error>`);
	}
	if (value.visionText !== null) {
		lines.push("<vision-description>");
		lines.push(value.visionText);
		lines.push("</vision-description>");
	}
	if (value.note !== null) lines.push(`<note>${value.note}</note>`);
	return [{ type: "text", text: lines.join("\n") }];
}

/** Register the `recognize_image` tool into the given context. */
function apply(ctx, config) {
	ctx.systemPrompt.section({
		name: "tool:recognize-image",
		order: 110,
		text: "Use the recognize_image tool — not read — when you need to see what is in an image: it returns the image's dimensions/format, extracts all visible text with Windows OCR, and (when configured) a vision-model description."
	});
	ctx.tools.register(defineTool({
		name: "recognize_image",
		description: "Recognize the content of a PNG/JPEG/WebP/GIF/BMP image file: reports dimensions and format, extracts all visible text via local Windows OCR, and — when a vision model endpoint is configured — returns a semantic description. Use this when asked to look at, read, describe, or identify anything in an image.",
		parameters: {
			image_path: {
				type: "string",
				required: true,
				description: "Path to the image file, resolved by the filesystem backend."
			},
			prompt: {
				type: "string",
				description: "Optional question or instruction about the image for the vision model; defaults to describing the image in detail."
			}
		},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					path: { type: "string", required: true },
					mediaType: { type: "string", required: true },
					bytes: { type: "integer", required: true },
					width: { type: "integer", required: true },
					height: { type: "integer", required: true },
					ocrLanguage: { type: "string" },
					ocrText: { type: "string" },
					ocrError: { type: "string" },
					visionText: { type: "string" },
					visionModel: { type: "string" },
					note: { type: "string" }
				}
			},
			render: (_args, value) => renderResult(value)
		},
		isConcurrencySafe: () => true,
		async execute(args, exec) {
			if (args.image_path.trim().length === 0) throw new Error("image_path must be a non-empty string");
			const mediaType = imageMediaTypeForPath(args.image_path);
			if (mediaType === undefined) throw new Error(`cannot recognize "${args.image_path}": only PNG/JPEG/WebP/GIF/BMP paths are supported`);

			const cwd = exec.agent?.session.header.cwd;
			const target = await ctx.fs.resolve(args.image_path, {
				...cwd !== undefined ? { cwd } : {},
				signal: exec.signal
			});
			const info = await ctx.fs.stat(target, exec.signal);
			if (info === undefined) throw new Error(`cannot recognize "${target.displayPath}": not found`);
			if (info.type !== "file") throw new Error(`cannot recognize "${target.displayPath}": not a regular file`);

			const data = Buffer.from(await ctx.fs.readBytes(target, exec.signal, config.maxImageBytes));
			ctx.emit("fs/observed", target, { kind: "present", version: info.version }, exec);

			// Temp copies for the OCR subprocess (the sandboxed fs may virtualize paths).
			const tmpDir = await mkdtemp(join(tmpdir(), "dsh-img-rec-"));
			const tmpImage = join(tmpDir, `image${extname(target.displayPath).toLowerCase()}`);
			const scriptPath = join(tmpDir, "ocr.ps1");
			await writeFile(tmpImage, data);
			await writeFile(scriptPath, OCR_SCRIPT, "utf8");
			try {
				const prompt = args.prompt !== undefined && args.prompt.trim().length > 0 ? args.prompt.trim() : "Describe this image in detail, including any visible text.";

				let ocr = null;
				let ocrError = null;
				try {
					ocr = await runOcr(scriptPath, tmpImage, config.ocrLanguage, exec.signal, config.ocrTimeoutMs);
				} catch (error) {
					ocrError = error.message;
				}

				let visionText = null;
				let visionModel = null;
				let note = null;
				if (config.visionBaseUrl !== "" && config.visionModel !== "") {
					const vision = await runVision(data, mediaType, prompt, config, exec.signal);
					visionText = vision.text;
					visionModel = config.visionModel;
					note = vision.note ?? null;
				}

				const ocrLines = ocr?.lines ?? [];
				return {
					path: target.displayPath,
					mediaType,
					bytes: data.byteLength,
					width: ocr?.width ?? 0,
					height: ocr?.height ?? 0,
					ocrLanguage: ocr?.ocrLanguage ?? null,
					ocrText: ocrLines.length > 0 ? ocrLines.slice(0, OCR_LINE_CAP).join("\n") : null,
					ocrError,
					visionText,
					visionModel,
					note
				};
			} finally {
				await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
			}
		},
		presentCall(args) {
			return {
				card: "generic",
				title: `Recognize image ${args.image_path}`,
				kind: "read",
				locations: [{ path: args.image_path }]
			};
		}
	}));
}

export { Config, apply, inject, name };
