import type { ContinuationKind, UserContent } from "../../protocol/items";

// Agent history replays and older journals can contain only text. Keep each
// released wording here, newest first.
const prompts = {
	resume: ["Continue where you left off."],
	after_update: [
		"Paradev restarted to install an update, which stopped your work before it finished, including any commands running in the background. Continue where you left off.",
	],
} as const satisfies Record<ContinuationKind, readonly [string, ...string[]]>;

export const CONTINUE_PROMPT = prompts.resume[0];
export const CONTINUE_AFTER_UPDATE_PROMPT = prompts.after_update[0];

export function continuePrompt(
	continuation: ContinuationKind = "resume",
): UserContent[] {
	return [{ type: "text", text: prompts[continuation][0], continuation }];
}

const replayKinds = new Map<string, ContinuationKind>();
for (const kind of Object.keys(prompts) as ContinuationKind[]) {
	for (const text of prompts[kind]) replayKinds.set(text, kind);
}

export function continuationKind(
	content: readonly UserContent[],
): ContinuationKind | undefined {
	const [part] = content;
	if (content.length !== 1 || part?.type !== "text" || part.hidden) return;
	return part.continuation ?? replayKinds.get(part.text);
}

export function isContinuePrompt(content: readonly UserContent[]): boolean {
	return continuationKind(content) !== undefined;
}

export type CutOffWork = {
	interrupted: boolean;
	prompts: UserContent[][];
	pausedPrompts: UserContent[][];
};

/**
 * A continue that was still waiting is not carried over: the chat counts as
 * interrupted, and the resume says it once.
 */
export function withoutWaitingContinues<Work extends CutOffWork>(
	work: Work,
): Work {
	const waiting = [...work.prompts, ...work.pausedPrompts];
	if (!waiting.some(isContinuePrompt)) return work;
	const rest = (prompts: UserContent[][]) =>
		prompts.filter((content) => !isContinuePrompt(content));
	return {
		...work,
		interrupted: true,
		prompts: rest(work.prompts),
		pausedPrompts: rest(work.pausedPrompts),
	};
}
