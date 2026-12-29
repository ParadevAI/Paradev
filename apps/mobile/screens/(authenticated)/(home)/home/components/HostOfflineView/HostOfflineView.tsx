import { formatRelativeTime } from "@superset/i18n/format";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useOrgHosts } from "@/hooks/useOrgHosts";
import { useRefreshHostsPresence } from "@/screens/(authenticated)/(home)/home/hooks/useRefreshHostsPresence";
import { useMinuteClock } from "@/screens/(authenticated)/(home)/hooks/useMinuteClock";
import { getLastSeenTime } from "@/screens/(authenticated)/(home)/utils/getLastSeenTime";
import { HostOfflineNotice } from "./components/HostOfflineNotice";
import { HostPresenceUnknownView } from "./components/HostPresenceUnknownView";
import { HostSetupPendingView } from "./components/HostSetupPendingView";

export function HostOfflineView({
	hostName,
	lastSeenAt,
}: {
	hostName: string;
	lastSeenAt: number | null | undefined;
}) {
	const router = useRouter();
	const { hosts } = useOrgHosts();
	const refreshPresence = useRefreshHostsPresence();
	const [checking, setChecking] = useState(false);
	const now = useMinuteClock(typeof lastSeenAt === "number");

	if (lastSeenAt === null) {
		return <HostSetupPendingView hostName={hostName} />;
	}
	if (lastSeenAt === undefined) {
		return <HostPresenceUnknownView hostName={hostName} />;
	}

	return (
		<HostOfflineNotice
			hostName={hostName}
			lastSeen={formatRelativeTime(getLastSeenTime(lastSeenAt, now), now)}
			checking={checking}
			onRetry={() => {
				setChecking(true);
				void refreshPresence().finally(() => setChecking(false));
			}}
			onSwitchHost={
				hosts.length > 1
					? () => router.push("/(authenticated)/(home)/filter/scope")
					: undefined
			}
		/>
	);
}
