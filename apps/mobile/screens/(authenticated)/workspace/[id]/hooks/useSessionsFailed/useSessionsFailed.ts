import { useState } from "react";
import { type HeldFailure, holdFailure } from "./utils/holdFailure";

/** Whether the last answer about a workspace's sessions was a failure. */
export function useSessionsFailed(list: {
	workspaceId: string | null;
	ready: boolean;
	failed: boolean;
}): boolean {
	const [held, setHeld] = useState<HeldFailure>({
		workspaceId: list.workspaceId,
		failed: false,
	});
	const next = holdFailure(held, list);
	if (next !== held) setHeld(next);
	return next.failed;
}
