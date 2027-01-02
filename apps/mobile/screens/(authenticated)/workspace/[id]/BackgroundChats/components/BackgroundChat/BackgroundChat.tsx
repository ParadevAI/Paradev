import { useQuery } from "@tanstack/react-query";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { hostServiceUrl } from "@/lib/host-service/client";
import { useHostCompatibility } from "../../../hooks/useHostCompatibility";
import {
	NO_PENDING_PROMPTS,
	usePendingPromptsStore,
} from "../../../stores/pendingPromptsStore";
import { runningLaunch } from "../../../utils/chatStarts";
import { workspaceStateQuery } from "../../utils/workspaceStateQuery";
import { BackgroundChatSession } from "./components/BackgroundChatSession";
import { useSendLimit } from "./hooks/useSendLimit";

const NO_HOST = { organizationId: "", machineId: "" };
const RECHECK = { failedMs: 2_000, absentMs: 2_000, archivedMs: 30_000 };

/**
 * One chat with prompts waiting and no screen. It wakes the workspace as the
 * screen does, and sends only when the host says the workspace is live now.
 */
export function BackgroundChat({
	sessionId,
	workspaceId,
	leftAt,
}: {
	sessionId: string;
	workspaceId: string;
	leftAt: number;
}) {
	const prompts = usePendingPromptsStore(
		(state) => state.bySession[sessionId] ?? NO_PENDING_PROMPTS,
	);
	const { host, cloud, sandboxWaking, sandboxRefusal } = useWorkspaceHost(
		workspaceId,
		{ wake: true },
	);
	const hostUrl = host
		? hostServiceUrl(host.organizationId, host.machineId)
		: null;
	const { incompatible } = useHostCompatibility(hostUrl);
	const refused = sandboxRefusal !== null || incompatible;
	useSendLimit({ sessionId, leftAt, refused });

	const workspace = useQuery({
		...workspaceStateQuery(host ?? NO_HOST, workspaceId, RECHECK),
		enabled: host !== null,
	});
	const live = host !== null && workspace.data === "live";

	if (!host || !hostUrl || refused || !live || runningLaunch(sessionId))
		return null;
	return (
		<BackgroundChatSession
			host={host}
			hostReady={cloud ? !sandboxWaking : undefined}
			hostUrl={hostUrl}
			prompts={prompts}
			sessionId={sessionId}
			workspaceId={workspaceId}
		/>
	);
}
