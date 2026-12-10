import { hostResumesChatInPlace } from "@superset/shared/host-version";

/**
 * A version check from before the wake may have failed against the asleep box,
 * so one made after it is asked first. Only that one failing falls back.
 */
export function resumePath({
	hostVersion,
	answered,
	failed,
	rechecked,
}: {
	hostVersion: string | null;
	answered: boolean;
	failed: boolean;
	rechecked: boolean;
}): "recheck" | "wait" | "inPlace" | "replace" {
	if (answered)
		return hostResumesChatInPlace(hostVersion) ? "inPlace" : "replace";
	if (!rechecked) return "recheck";
	return failed ? "replace" : "wait";
}
