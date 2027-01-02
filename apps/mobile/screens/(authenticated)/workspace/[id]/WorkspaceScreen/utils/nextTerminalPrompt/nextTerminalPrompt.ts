import type { UserContent } from "@superset/chat/protocol";
import { usePendingPromptsStore } from "../../../stores/pendingPromptsStore";

/** Drops the prompts an earlier run of the app saved for the terminal, then gives the next one typed in this run. */
export function nextTerminalPrompt(
	terminalId: string,
): UserContent[] | undefined {
	usePendingPromptsStore.getState().clearFromLastRun(terminalId);
	return usePendingPromptsStore.getState().bySession[terminalId]?.[0]?.content;
}
