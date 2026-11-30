import { useLingui } from "@lingui/react/macro";
import { i18n } from "@superset/i18n";
import { Link } from "@tanstack/react-router";
import { useKnownHosts } from "renderer/hooks/known-hosts/useKnownHosts";
import { useWorkspace } from "../../../providers/WorkspaceProvider";
import { LOCAL_HOST_SERVICE_DETAIL } from "../../../providers/WorkspaceProvider/utils/localHostServiceDetail";
import { useCountdown } from "../../hooks/useCountdown";
import { useHostConnectionNotice } from "../../hooks/useHostConnectionNotice";
import { ConnectionPill, WAKE_UP_ESTIMATE_SECONDS } from "../ConnectionPill";

/** The open workspace's host connection, shown only while it is not answering. */
export function HostConnectionPill() {
	const { t } = useLingui();
	const { workspace } = useWorkspace();
	const {
		visible,
		isLocalHost,
		isSandbox,
		isDegraded,
		isAccessDenied,
		isReconnecting,
		isLocalRestartInFlight,
		isCheckFailing,
		isWakingUp,
		hasConnected,
		reachabilityDetail,
		retry,
	} = useHostConnectionNotice();
	const { hosts: hostRows } = useKnownHosts();
	const secondsLeft = useCountdown(
		isWakingUp && isDegraded ? WAKE_UP_ESTIMATE_SECONDS : 0,
	);

	if (!visible) return null;

	const settingsHostId = isSandbox ? null : workspace.hostId;
	const hostRow = hostRows.find(
		(host) =>
			host.organizationId === workspace.organizationId &&
			host.machineId === workspace.hostId,
	);
	const hostName = isSandbox
		? t({ message: "Cloud workspace" })
		: (hostRow?.name ??
			(isLocalHost
				? t({ message: "This device" })
				: t({ message: "Unknown host" })));
	const detail = isLocalRestartInFlight
		? i18n._(LOCAL_HOST_SERVICE_DETAIL.starting)
		: isSandbox && !isAccessDenied
			? isReconnecting
				? t({
						message:
							"This cloud workspace is waking up, which can take up to 30 seconds after it has been idle.",
					})
				: t({
						message:
							"Couldn't reach this cloud workspace. It may still be waking up. Try again.",
					})
			: isCheckFailing
				? isLocalHost
					? t({
							message:
								"Try again, or restart the host service from the Paradev tray menu.",
						})
					: t({
							message: "Please try again, or restart Paradev on that device.",
						})
				: reachabilityDetail;
	const label = isCheckFailing
		? t({ message: "Can't reach the host" })
		: isAccessDenied
			? t({ message: "Access denied" })
			: isLocalRestartInFlight
				? t({ message: "Restarting…" })
				: !isReconnecting
					? t({ message: "Disconnected" })
					: isWakingUp
						? secondsLeft > 0
							? t({ message: "Waking up workspace" })
							: t({ message: "Still waking up…" })
						: hasConnected
							? t({ message: "Reconnecting…" })
							: t({ message: "Connecting…" });

	return (
		<ConnectionPill
			label={label}
			detail={detail}
			title={hostName}
			dialing={
				!isAccessDenied &&
				(isReconnecting || isLocalRestartInFlight || isCheckFailing)
			}
			denied={isAccessDenied}
			trailing={
				isWakingUp && secondsLeft > 0
					? t({ message: `~${secondsLeft}s` })
					: null
			}
			actions={
				settingsHostId ? (
					<Link
						to="/settings/hosts/$hostId"
						params={{ hostId: settingsHostId }}
						className="shrink-0 rounded-full px-2.5 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
					>
						{t({ message: "Host settings" })}
					</Link>
				) : null
			}
			onRetry={retry}
		/>
	);
}
