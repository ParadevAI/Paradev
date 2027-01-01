import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getTemplatePath } from "./config";
import { APP_HOME_DIR_NAME, getHooksDir } from "./paths";
import { writeFileIfChanged } from "./write-file-if-changed";

export const CODEX_IMAGE_SCRIPT_NAME = "codex-image.sh";
export const CODEX_IMAGE_SCRIPT_MARKER = "# Paradev Codex image hook v1";
export const CODEX_IMAGE_HOOK_PATH = "/agent-hooks/codex-image";
export const CODEX_IMAGE_HOOK_TERMINAL_HEADER = "x-paradev-terminal-id";
export const CODEX_IMAGE_ENDPOINT_ENV = "SUPERSET_CODEX_IMAGE_ENDPOINT";

const HOOK_COMMAND = `[ -n "$SUPERSET_HOME_DIR" ] && [ -x "$SUPERSET_HOME_DIR/hooks/${CODEX_IMAGE_SCRIPT_NAME}" ] && "$SUPERSET_HOME_DIR/hooks/${CODEX_IMAGE_SCRIPT_NAME}" || true`;
const HOOK_MATCHER = "^view_image$";
/** How Codex names the first PreToolUse hook that a launch flag defines. */
const HOOK_KEY = "/<session-flags>/config.toml:pre_tool_use:0:0";

/**
 * Codex's own hash of the hook: SHA-256 of its JSON with sorted keys and the
 * default timeout. With a different hash, Codex skips the hook.
 */
function codexHookHash(): string {
	const identity = {
		event_name: "pre_tool_use",
		hooks: [
			{ async: false, command: HOOK_COMMAND, timeout: 600, type: "command" },
		],
		matcher: HOOK_MATCHER,
	};
	const hash = createHash("sha256").update(JSON.stringify(identity));
	return `sha256:${hash.digest("hex")}`;
}

/**
 * Defines the hook for one launch and trusts only it. `codex app-server`, which
 * chats use, ignores `--dangerously-bypass-hook-trust`.
 */
export function getCodexImageHookArgs(): string[] {
	const [matcher, command, key, hash] = [
		HOOK_MATCHER,
		HOOK_COMMAND,
		HOOK_KEY,
		codexHookHash(),
	].map((value) => JSON.stringify(value));
	return [
		"-c",
		`hooks.PreToolUse=[{matcher=${matcher},hooks=[{type="command",command=${command}}]}]`,
		"-c",
		`hooks.state={${key}={trusted_hash=${hash}}}`,
	];
}

export function getCodexImageScriptPath(): string {
	return path.join(getHooksDir(), CODEX_IMAGE_SCRIPT_NAME);
}

export function getCodexImageScriptContent(): string {
	return fs
		.readFileSync(getTemplatePath("codex-image.template.sh"), "utf-8")
		.replaceAll("{{MARKER}}", CODEX_IMAGE_SCRIPT_MARKER)
		.replaceAll("{{APP_HOME_DIR_NAME}}", APP_HOME_DIR_NAME)
		.replaceAll("{{HOOK_PATH}}", CODEX_IMAGE_HOOK_PATH)
		.replaceAll("{{TERMINAL_HEADER}}", CODEX_IMAGE_HOOK_TERMINAL_HEADER)
		.replaceAll("{{ENDPOINT_ENV}}", CODEX_IMAGE_ENDPOINT_ENV);
}

export function createCodexImageScript(): void {
	const changed = writeFileIfChanged(
		getCodexImageScriptPath(),
		getCodexImageScriptContent(),
		0o755,
	);
	(changed ? console.log : console.debug)(
		`[agent-setup] ${changed ? "Updated" : "Verified"} Codex image hook`,
	);
}
