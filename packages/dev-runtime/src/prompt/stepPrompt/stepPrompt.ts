import { appsPrompt } from "../../apps/appsPrompt/index.ts";
import type { DevDefinition } from "../../definition/index.ts";
import {
	memoryPrompt,
	ownerNotesPrompt,
	type ReadAgentFile,
} from "../memory/index.ts";
import { identityLine, orientationPrompt } from "../orientation/index.ts";
import { platformPrompt } from "../platform/index.ts";

/**
 * A turn step's system prompt, in the box runner's order: who the Dev is and its owner's instructions, then the
 * chat's rules and memory, its apps, and the platform's part last. `read` reads the Dev's files. `ownerNotes`: the
 * owner's preferences as Paradev stores them; without it they are the Dev's `memory/you.md`.
 */
export function stepPrompt(
	definition: DevDefinition,
	read: ReadAgentFile,
	ownerNotes?: string,
) {
	const { identity, agentDir, chatId, ownerOneToOne, devAsk } =
		definition.instructions;
	const ownerNotesStored = ownerNotes !== undefined;
	return {
		preamble: () =>
			[
				identityLine(identity),
				...(identity
					? [orientationPrompt(identity, agentDir, { ownerNotesStored })]
					: []),
				...ownerNotesPrompt({
					agentDir,
					identity,
					ownerOneToOne,
					read,
					ownerNotesStored,
				}),
			].join("\n\n"),
		sections: () => [
			...memoryPrompt({
				agentDir,
				groupId: chatId,
				ownerOneToOne,
				devAsk,
				read,
				ownerNotes,
			}),
			...appsPrompt(definition.apps),
			platformPrompt({ ownerNotesStored }),
		],
	};
}
