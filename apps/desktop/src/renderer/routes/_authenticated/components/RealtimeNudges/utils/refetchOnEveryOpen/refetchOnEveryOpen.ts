import {
	REALTIME_NUDGE_KINDS,
	type RealtimeNudgeKind,
} from "@superset/shared/realtime";

export function refetchOnEveryOpen(
	socket: Pick<EventTarget, "addEventListener">,
	invalidate: (kinds: readonly RealtimeNudgeKind[]) => void,
): void {
	socket.addEventListener("open", () => invalidate(REALTIME_NUDGE_KINDS));
}
