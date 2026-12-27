import type { Status } from "../../DesktopPane";

const MAX_RETRIES = 7;

export function desktopRetryDelayMs(
	status: Status,
	hostOpen: boolean,
	retries: number,
): number | null {
	if (!hostOpen || status !== "error" || retries >= MAX_RETRIES) return null;
	return Math.min(1_000 * 2 ** retries, 10_000);
}
