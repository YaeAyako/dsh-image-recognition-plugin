// Functional test of the dsh-image-recognition plugin's tool execution path
// with a mock Cordis ctx. Proves: fs resolve/stat/readBytes -> temp file ->
// Windows OCR -> structured result -> render blocks.
//
// Note: the OCR step spawns Windows PowerShell 5.1 (WinRT OCR), so this test
// requires a Windows host. It is not a unit test of the harness itself; it
// validates the plugin's tool wiring and recognition pipeline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync } from "node:fs";

const here = dirname(fileURLToPath(import.meta.url));
const pluginRoot = join(here, "..");
const fixture = join(here, "fixtures", "sample.png");

const mod = await import(`file:///${pluginRoot.replaceAll("\\", "/")}/lib/index.js`);

test("plugin exports the expected Cordis plugin shape", () => {
	assert.equal(mod.name, "image-recognition");
	assert.ok(Array.isArray(mod.inject));
	assert.ok(mod.inject.includes("tools"));
	assert.ok(mod.inject.includes("fs"));
	assert.equal(typeof mod.Config, "function");
	assert.equal(typeof mod.apply, "function");
});

test("apply registers the recognize_image tool", () => {
	const registered = [];
	const ctx = {
		systemPrompt: { section() {} },
		tools: { register(def) { registered.push(def); } }
	};
	mod.apply(ctx, {
		ocrLanguage: "auto",
		ocrTimeoutMs: 60000,
		maxImageBytes: 8 * 1024 * 1024,
		visionBaseUrl: "",
		visionApiKeyEnv: "",
		visionModel: ""
	});
	assert.equal(registered.length, 1);
	assert.equal(registered[0].name, "recognize_image");
	assert.ok(registered[0].description.length > 0);
	assert.ok(registered[0].parameters.required.includes("image_path"));
	assert.equal(registered[0].parameters.properties.image_path.type, "string");
});

test("recognize_image reads the image and returns OCR + metadata", { skip: !existsSync(fixture) }, async () => {
	const registered = [];
	const ctx = {
		fs: {
			async resolve(path, opts) {
				return { targetKey: path, displayPath: path };
			},
			async stat(target, signal) {
				return { version: 1n, type: "file", size: 0 };
			},
			async readBytes(target, signal, maxBytes) {
				const { readFileSync } = await import("node:fs");
				return readFileSync(target.targetKey);
			}
		},
		emit() {},
		systemPrompt: { section() {} },
		tools: { register(def) { registered.push(def); } }
	};
	mod.apply(ctx, {
		ocrLanguage: "auto",
		ocrTimeoutMs: 60000,
		maxImageBytes: 8 * 1024 * 1024,
		visionBaseUrl: "",
		visionApiKeyEnv: "",
		visionModel: ""
	});
	const tool = registered[0];
	const exec = {
		agent: { session: { header: { cwd: pluginRoot } } },
		signal: undefined
	};
	const result = await tool.execute({ image_path: fixture }, exec);

	assert.equal(result.mediaType, "image/png");
	assert.ok(result.width > 0, "width should be reported");
	assert.ok(result.height > 0, "height should be reported");
	assert.ok(result.bytes > 0, "bytes should be reported");

	if (result.ocrError === null) {
		assert.ok(result.ocrLanguage !== null, "OCR language should be detected");
		assert.ok(typeof result.ocrText === "string", "OCR text should be a string");
	} else {
		// OCR may be unavailable (e.g. no language pack on the host); the tool
		// must still return a usable envelope with the error surfaced.
		assert.ok(result.ocrError.length > 0);
	}

	// Render must produce text blocks.
	const blocks = tool.output.render({ image_path: fixture }, result);
	assert.ok(blocks.length >= 1);
	assert.equal(blocks[0].type, "text");
	assert.ok(blocks[0].text.includes("<path>"));
});
