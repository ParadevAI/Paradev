import type { ToolAnnotations } from "@earendil-works/pi-mcp";

/** What the next attempt of a step does with an app tool call that has no result. */
export type ReplayDecision = "replay" | "may_have_run";

/** A tool that only reads, or that has the same effect when called twice, is called again; any other may have run. */
export const replayRule = (
	annotations: ToolAnnotations | null | undefined,
): ReplayDecision =>
	annotations?.readOnlyHint === true || annotations?.idempotentHint === true
		? "replay"
		: "may_have_run";

/** The result the model sees for a call that may have run. */
export const mayHaveRunText = (toolCallId: string) =>
	`The tool call ${toolCallId} stopped before it gave a result. It may have run. Check if it did before you call the tool again.`;
