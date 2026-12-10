import { hostResumesChatInPlace } from "@superset/shared/host-version";

/** A check that failed against the asleep box is asked once more; only that one failing falls back. */
export function resumePath({
	hostVersion,
	answered,
	checking,
	rechecked,
}: {
	hostVersion: string | null;
	answered: boolean;
	checking: boolean;
	rechecked: boolean;
}): "recheck" | "wait" | "inPlace" | "replace" {
	if (answered)
		return hostResumesChatInPlace(hostVersion) ? "inPlace" : "replace";
	if (checking) return "wait";
	return rechecked ? "replace" : "recheck";
}
