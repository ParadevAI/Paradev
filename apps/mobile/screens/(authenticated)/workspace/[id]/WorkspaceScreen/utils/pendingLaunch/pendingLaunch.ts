import { usePendingCloudCreatesStore } from "@/hooks/useCloudWorkspaces/stores/pendingCloudCreatesStore";
import { usePendingPromptsStore } from "../../../stores/pendingPromptsStore";

// Counted from create: the box boots, then waits up to 2 minutes for its env and checkout.
export const LAUNCH_BACKSTOP_MS = 5 * 60_000;

export function launchStage({
	launch,
	rows,
	cloudStatus,
	unreachable,
	picked,
}: {
	launch: { sessionId: string; terminalId: string } | null;
	rows: readonly { terminalId: string }[];
	cloudStatus: string | null | undefined;
	unreachable: boolean;
	picked: string | null;
}): "starting" | "unreachable" | "chat" | "ended" | null {
	if (!launch) return null;
	const listed = (id: string) => rows.some((row) => row.terminalId === id);
	if (listed(launch.sessionId)) return "chat";
	if (
		cloudStatus === null ||
		cloudStatus === "failed" ||
		listed(launch.terminalId) ||
		(picked && picked !== launch.sessionId)
	)
		return "ended";
	return unreachable ? "unreachable" : "starting";
}

export function dropLaunch(workspaceId: string, keepQueued = false): string {
	const creates = usePendingCloudCreatesStore.getState();
	const sessionId = creates.byId[workspaceId]?.launch?.sessionId;
	creates.put(workspaceId, { row: null, launch: null });
	if (!sessionId || keepQueued) return "";
	const prompts = usePendingPromptsStore.getState();
	const text = (prompts.bySession[sessionId] ?? [])
		.map((prompt) =>
			prompt
				.flatMap((part) => (part.type === "text" ? [part.text] : []))
				.join(""),
		)
		.join("\n\n");
	prompts.clear(sessionId);
	return text;
}
