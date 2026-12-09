import type { Status } from "../../DesktopPane";

export function desktopRetryDelayMs(
	status: Status,
	hostOpen: boolean,
	retries: number,
): number | null {
	if (!hostOpen || status !== "error") return null;
	return Math.min(1_000 * 2 ** retries, 10_000);
}
