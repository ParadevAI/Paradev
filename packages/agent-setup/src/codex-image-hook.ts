import fs from "node:fs";
import path from "node:path";
import { getTemplatePath } from "./config";
import { APP_HOME_DIR_NAME, getHooksDir } from "./paths";
import { writeFileIfChanged } from "./write-file-if-changed";

export const CODEX_IMAGE_SCRIPT_NAME = "codex-image.sh";
export const CODEX_IMAGE_SCRIPT_MARKER = "# Paradev Codex image hook v1";
export const CODEX_IMAGE_HOOK_PATH = "/agent-hooks/codex-image";
export const CODEX_IMAGE_HOOK_TERMINAL_HEADER = "x-paradev-terminal-id";

export function getCodexImageScriptPath(): string {
	return path.join(getHooksDir(), CODEX_IMAGE_SCRIPT_NAME);
}

export function getCodexImageScriptContent(): string {
	return fs
		.readFileSync(getTemplatePath("codex-image.template.sh"), "utf-8")
		.replaceAll("{{MARKER}}", CODEX_IMAGE_SCRIPT_MARKER)
		.replaceAll("{{APP_HOME_DIR_NAME}}", APP_HOME_DIR_NAME)
		.replaceAll("{{HOOK_PATH}}", CODEX_IMAGE_HOOK_PATH)
		.replaceAll("{{TERMINAL_HEADER}}", CODEX_IMAGE_HOOK_TERMINAL_HEADER);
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
