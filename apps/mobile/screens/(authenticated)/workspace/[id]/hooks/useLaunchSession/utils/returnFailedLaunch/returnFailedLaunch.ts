import { usePendingCloudCreatesStore } from "@/hooks/useCloudWorkspaces";
import { usePendingPromptsStore } from "../../../../stores/pendingPromptsStore";
import { draftAfterFailedStart } from "../draftAfterFailedStart";

/** A launch whose chat never started gives its queued text back to the composer. */
export function returnFailedLaunch(
	workspaceId: string,
	launchId: string,
): void {
	const prompts = usePendingPromptsStore.getState();
	const creates = usePendingCloudCreatesStore.getState();
	const draft = draftAfterFailedStart(
		(prompts.bySession[launchId] ?? []).map((prompt) => prompt.content),
		creates.byId[workspaceId]?.draft ?? null,
	);
	prompts.clear(launchId);
	if (draft) creates.put(workspaceId, { draft });
}
