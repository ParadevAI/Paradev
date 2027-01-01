import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	CODEX_IMAGE_HOOK_PATH,
	CODEX_IMAGE_HOOK_TERMINAL_HEADER,
} from "@superset/agent-setup/codex-image-hook";
import { Hono } from "hono";
import sharp from "sharp";
import { registerCodexImageHook } from "./codexImageHook";

let dir: string;
const app = new Hono();
registerCodexImageHook(app, { isCodexTerminal: (id) => id === "codex" });

function callHook(toolInput: unknown, terminalId = "codex") {
	return app.request(CODEX_IMAGE_HOOK_PATH, {
		method: "POST",
		headers: { [CODEX_IMAGE_HOOK_TERMINAL_HEADER]: terminalId },
		body: JSON.stringify({ cwd: dir, tool_input: toolInput }),
	});
}

beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), "codex-image-hook-test-"));
	const raw = { width: 800, height: 600, channels: 3 as const };
	await sharp(randomBytes(800 * 600 * 3), { raw })
		.png()
		.toFile(join(dir, "photo.png"));
});

afterAll(() => rm(dir, { recursive: true, force: true }));

describe("registerCodexImageHook", () => {
	it("points Codex to a smaller copy and keeps its other input", async () => {
		const response = await callHook({ path: "photo.png", detail: "high" });
		expect(response.status).toBe(200);
		const { hookSpecificOutput } = (await response.json()) as {
			hookSpecificOutput: { updatedInput: { path: string } };
		};
		expect(hookSpecificOutput).toMatchObject({
			hookEventName: "PreToolUse",
			permissionDecision: "allow",
			updatedInput: { detail: "high" },
		});
		const copy = await stat(hookSpecificOutput.updatedInput.path);
		const original = await stat(join(dir, "photo.png"));
		expect(copy.size).toBeLessThan(original.size);
	});

	it.each([
		[
			"the agent asks for the original",
			{ path: "photo.png", detail: "original" },
		],
		["the file does not exist", { path: "missing.png" }],
		["the input is not known", { file: "photo.png" }],
	])("keeps the original when %s", async (_, toolInput) => {
		expect((await callHook(toolInput)).status).toBe(204);
	});

	it("refuses a caller that is not a Codex terminal", async () => {
		expect((await callHook({ path: "photo.png" }, "other")).status).toBe(404);
	});
});
