import { appsPrompt } from "../../apps/appsPrompt/index.ts";
import type { DevDefinition } from "../../definition/index.ts";
import {
	memoryPrompt,
	ownerNotesPrompt,
	type ReadAgentFile,
} from "../memory/index.ts";
import { identityLine, orientationPrompt } from "../orientation/index.ts";
import { PLATFORM_PROMPT, THREADS_PROMPT } from "../platform/index.ts";

/**
 * A turn step's system prompt, in the box runner's order: who the Dev is and its owner's instructions, then the
 * chat's rules and memory, its apps, and the platform's part last. `read` reads the Dev's files.
 * `controlsThreads`: the turn has the `threads` tool.
 */
export function stepPrompt(
	definition: DevDefinition,
	read: ReadAgentFile,
	opts: { controlsThreads?: boolean } = {},
) {
	const { identity, agentDir, chatId, ownerOneToOne, devAsk } =
		definition.instructions;
	return {
		preamble: () =>
			[
				identityLine(identity),
				...(identity ? [orientationPrompt(identity, agentDir)] : []),
				...ownerNotesPrompt({
					agentDir,
					identity,
					ownerOneToOne,
					read,
				}),
			].join("\n\n"),
		sections: () => [
			...memoryPrompt({
				agentDir,
				groupId: chatId,
				ownerOneToOne,
				devAsk,
				read,
			}),
			...appsPrompt(definition.apps),
			...(opts.controlsThreads ? [THREADS_PROMPT] : []),
			PLATFORM_PROMPT,
		],
	};
}
