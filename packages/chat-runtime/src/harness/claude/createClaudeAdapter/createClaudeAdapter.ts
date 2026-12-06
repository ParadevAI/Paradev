import type { HarnessAdapter } from "../../types";
import type { ClaudeAdapterOptions, ClaudeQuery } from "../claudeAdapter";
import { ClaudeAdapter } from "../claudeAdapter";

let sdkQuery: ClaudeQuery | undefined;

/**
 * The one place the real SDK is wired in: everything else takes `query`
 * injected so tests never spawn a Claude Code process. The SDK loads on the
 * first launch, not with the host: the adapter calls `query` only after
 * `launch` resolves.
 */
export function createClaudeAdapter(options?: {
	pathToClaudeCodeExecutable?: string;
	launch?: ClaudeAdapterOptions["launch"];
	resolveAttachment?: ClaudeAdapterOptions["resolveAttachment"];
}): HarnessAdapter {
	return new ClaudeAdapter({
		query: (params) => {
			if (!sdkQuery) throw new Error("Claude Agent SDK is not loaded");
			return sdkQuery(params);
		},
		pathToClaudeCodeExecutable: options?.pathToClaudeCodeExecutable,
		launch: async () => {
			sdkQuery ??= (await import("@anthropic-ai/claude-agent-sdk")).query;
			return (await options?.launch?.()) ?? {};
		},
		resolveAttachment: options?.resolveAttachment,
	});
}
