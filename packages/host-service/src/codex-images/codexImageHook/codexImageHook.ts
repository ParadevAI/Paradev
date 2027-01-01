import { resolve } from "node:path";
import {
	CODEX_IMAGE_HOOK_PATH,
	CODEX_IMAGE_HOOK_TERMINAL_HEADER,
} from "@superset/agent-setup/codex-image-hook";
import type { Hono } from "hono";
import { z } from "zod";
import { compactImage } from "../compactImage";

const hookInput = z.object({
	cwd: z.string(),
	tool_input: z.looseObject({
		path: z.string().min(1),
		detail: z.string().nullish(),
	}),
});

/**
 * Answers Codex's PreToolUse hook for `view_image` with the path of a smaller
 * copy. Has no auth, like `notifications.hook`: the caller must name a live
 * Codex terminal, and gets back a path, never file content.
 */
export function registerCodexImageHook(
	app: Hono,
	{ isCodexTerminal }: { isCodexTerminal: (terminalId: string) => boolean },
): void {
	app.post(CODEX_IMAGE_HOOK_PATH, async (c) => {
		const terminalId = c.req.header(CODEX_IMAGE_HOOK_TERMINAL_HEADER);
		if (!terminalId || !isCodexTerminal(terminalId)) return c.body(null, 404);

		const input = hookInput.safeParse(await c.req.json().catch(() => null));
		if (!input.success) return c.body(null, 204);
		const { cwd, tool_input } = input.data;
		if (tool_input.detail === "original") return c.body(null, 204);

		try {
			const compact = await compactImage(resolve(cwd, tool_input.path));
			if (!compact) return c.body(null, 204);
			return c.json({
				hookSpecificOutput: {
					hookEventName: "PreToolUse",
					permissionDecision: "allow",
					updatedInput: { ...tool_input, path: compact.path },
				},
			});
		} catch (error) {
			console.warn("[codex-images] could not make an image smaller", error);
			return c.body(null, 204);
		}
	});
}
