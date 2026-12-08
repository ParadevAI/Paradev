import type { PendingCloudLaunch } from "@/hooks/useCloudWorkspaces";
import { usePendingPromptsStore } from "../../../stores/pendingPromptsStore";

// From the host answering: the box can wait minutes for its env and checkout first.
export const LAUNCH_BACKSTOP_MS = 120_000;

export function launchStage({
	launch,
	rows,
	failed,
	hostAnswered,
}: {
	launch: PendingCloudLaunch | null;
	rows: readonly { terminalId: string }[];
	failed: boolean;
	hostAnswered: boolean;
}): "starting" | "answered" | "chat" | "ended" | null {
	if (!launch) return null;
	const listed = (id: string) => rows.some((row) => row.terminalId === id);
	if (listed(launch.sessionId)) return "chat";
	if (failed || listed(launch.terminalId)) return "ended";
	return hostAnswered ? "answered" : "starting";
}

/** Follow-ups queued for a chat that never came, as one text, removed from the queue. */
export function takeQueuedText(sessionId: string): string {
	const store = usePendingPromptsStore.getState();
	const text = (store.bySession[sessionId] ?? [])
		.map((prompt) =>
			prompt
				.flatMap((part) => (part.type === "text" ? [part.text] : []))
				.join(""),
		)
		.join("\n\n");
	store.clear(sessionId);
	return text;
}
