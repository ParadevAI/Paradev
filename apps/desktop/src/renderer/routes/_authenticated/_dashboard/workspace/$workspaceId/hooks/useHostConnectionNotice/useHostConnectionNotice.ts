import {
	reconnectEventBusIfDown,
	useWorkspaceHostUrl,
} from "@superset/workspace-client";
import { useDelayElapsed } from "renderer/hooks/useDelayElapsed";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { useSandboxAccess } from "renderer/routes/_authenticated/providers/SandboxAccessProvider";
import { useHostReachability } from "../../../hooks/useHostReachability";
import { useWorkspace } from "../../../providers/WorkspaceProvider";
import { useChatSessionChecksFailing } from "../usePaneRegistry/components/ChatPane/components/AcpChatPane/hooks/useChatSessionLiveness";

/** Longer than the 2s liveness retry, so one failed check on a waking box shows nothing. */
const CHECK_FAILURE_GRACE_MS = 5_000;

export function useHostConnectionNotice() {
	const { workspace } = useWorkspace();
	const hostUrl = useWorkspaceHostUrl();
	const { machineId, hostServiceStatus } = useLocalHostService();
	const reachability = useHostReachability(hostUrl);
	const checks = useChatSessionChecksFailing(hostUrl);
	const checksFailing = useDelayElapsed(checks.failing, CHECK_FAILURE_GRACE_MS);
	const {
		targets: sandboxes,
		usageRefusal,
		wakeOpenWorkspace,
	} = useSandboxAccess();

	const { isDegraded, isAccessDenied, isReconnecting } = reachability;
	const isLocalHost = workspace.hostId === machineId;
	const isSandbox = sandboxes.some(
		(sandbox) => sandbox.workspaceId === workspace.hostId,
	);
	const isLocalRestartInFlight =
		isLocalHost && hostServiceStatus === "starting";
	const isCheckFailing =
		checksFailing && !isDegraded && !isAccessDenied && !isLocalRestartInFlight;
	const visible =
		usageRefusal?.workspaceId !== workspace.hostId &&
		(isDegraded || isAccessDenied || isCheckFailing);

	const retry = isCheckFailing
		? checks.retry
		: isSandbox
			? () => {
					reachability.retry();
					void wakeOpenWorkspace().then(
						() => reconnectEventBusIfDown(hostUrl),
						() => {},
					);
				}
			: reachability.retry;

	return {
		visible,
		isLocalHost,
		isSandbox,
		isDegraded,
		isAccessDenied,
		isReconnecting,
		isLocalRestartInFlight,
		isCheckFailing,
		isWakingUp: isSandbox && isReconnecting && !isAccessDenied,
		hasConnected: reachability.hasConnected,
		reachabilityDetail: reachability.detail,
		retry,
	};
}
