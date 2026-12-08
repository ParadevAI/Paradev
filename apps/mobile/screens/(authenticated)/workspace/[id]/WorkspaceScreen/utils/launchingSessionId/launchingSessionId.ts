import type { PendingCloudLaunch } from "@/hooks/useCloudWorkspaces";

// The box only logs a launch that fails, so no row may ever arrive.
export const LAUNCH_BACKSTOP_MS = 120_000;

export function launchingSessionId({
	launch,
	rows,
	failed,
	now,
	backstopMs = LAUNCH_BACKSTOP_MS,
}: {
	launch: PendingCloudLaunch | null;
	rows: readonly { terminalId: string }[];
	failed: boolean;
	now: number;
	backstopMs?: number;
}): string | null {
	if (!launch || failed || now >= launch.startedAt + backstopMs) return null;
	const launched = rows.some(
		({ terminalId }) =>
			terminalId === launch.sessionId || terminalId === launch.terminalId,
	);
	return launched ? null : launch.sessionId;
}
