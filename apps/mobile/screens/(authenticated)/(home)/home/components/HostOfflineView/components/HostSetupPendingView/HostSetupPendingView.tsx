import { COMPANY } from "@superset/shared/constants";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect } from "react";
import { openUrl } from "@/lib/open-url";
import { posthog } from "@/lib/posthog";
import { useRefreshHostsPresence } from "@/screens/(authenticated)/(home)/home/hooks/useRefreshHostsPresence";
import { HostSetupSteps } from "./components/HostSetupSteps";

const REMOTE_ACCESS_DOCS_URL = `${COMPANY.DOCS_URL}/remote-access`;
const PRESENCE_POLL_MS = 5_000;

export function HostSetupPendingView({ hostName }: { hostName: string }) {
	const refreshPresence = useRefreshHostsPresence();

	useEffect(() => {
		posthog.capture("host_setup_pending_shown");
	}, []);

	useFocusEffect(
		useCallback(() => {
			const timer = setInterval(() => void refreshPresence(), PRESENCE_POLL_MS);
			return () => clearInterval(timer);
		}, [refreshPresence]),
	);

	return (
		<HostSetupSteps
			hostName={hostName}
			onOpenGuide={() => openUrl(REMOTE_ACCESS_DOCS_URL)}
		/>
	);
}
