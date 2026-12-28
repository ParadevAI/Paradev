import { isTelemetryEnabled } from "@superset/agent-setup/telemetry";
import hostServicePackageJson from "@superset/host-service/package.json" with {
	type: "json",
};
import { getHostId } from "@superset/shared/host-info";
import type { ApiClient } from "../../types";
import type { GitHubConnectivityEvent } from "./utils/github-availability";

export function trackGitHubConnectivity(
	api: ApiClient,
	report: GitHubConnectivityEvent,
): void {
	try {
		if (!isTelemetryEnabled()) return;
		void api.analytics.captureEvent
			.mutate({
				source: "host_service",
				event: report.event,
				properties: {
					host_id: getHostId(),
					host_kind:
						process.env.SUPERSET_HOST_RUN_MODE === "sandbox"
							? "cloud"
							: "local",
					host_service_version: hostServicePackageJson.version,
					failure_kind: report.failureKind,
					consecutive_failures: report.attempts,
					elapsed_ms: report.elapsedMs,
					hold_ms: report.holdMs,
				},
			})
			.catch(() => {});
	} catch (error) {
		console.warn("[pull-requests] could not report GitHub connectivity", error);
	}
}
