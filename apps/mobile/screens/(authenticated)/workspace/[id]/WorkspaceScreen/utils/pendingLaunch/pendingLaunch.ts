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

/** Only a chat that settled with no history shows its first prompt never ran; otherwise the server may still deliver it. */
export function dropLaunch(
	workspaceId: string,
	end: "chat" | "lost" | "ended" = "ended",
): string {
	const creates = usePendingCloudCreatesStore.getState();
	const launch = creates.byId[workspaceId]?.launch;
	creates.put(workspaceId, { row: null, launch: null });
	if (!launch || end === "chat") return "";
	const prompts = usePendingPromptsStore.getState();
	const followUps = (prompts.bySession[launch.sessionId] ?? []).map((prompt) =>
		prompt
			.flatMap((part) => (part.type === "text" ? [part.text] : []))
			.join(""),
	);
	prompts.clear(launch.sessionId);
	return [end === "lost" ? launch.prompt : "", ...followUps]
		.filter(Boolean)
		.join("\n\n");
}
