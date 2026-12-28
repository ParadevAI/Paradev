import type {
	ContinuationKind,
	UserContent,
	UserMessage,
} from "../../protocol/items";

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

const releasedPrompts = new Map<string, ContinuationKind>();
for (const kind of Object.keys(prompts) as ContinuationKind[]) {
	for (const text of prompts[kind]) releasedPrompts.set(text, kind);
}

export function continuationKind({
	content,
	clientId,
	from,
}: Pick<UserMessage, "content" | "clientId" | "from">):
	| ContinuationKind
	| undefined {
	const [part] = content;
	if (from || content.length !== 1 || part?.type !== "text" || part.hidden)
		return;
	// A client can supply the label. Only released prompts can replace queued work.
	const kind = releasedPrompts.get(part.text);
	if (part.continuation) return part.continuation === kind ? kind : undefined;
	// A live send carries a client id. Agent history replays only the text.
	return clientId ? undefined : kind;
}

export function isContinuePrompt(content: UserContent[]): boolean {
	return continuationKind({ content }) !== undefined;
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
