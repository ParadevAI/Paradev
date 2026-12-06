import { useEffect, useEffectEvent, useState } from "react";
import { PENDING_CLOUD_LAUNCH_TIMEOUT_MS } from "../../../../../PendingCloudLaunchPane/hooks/usePendingCloudLaunch/constants";

export function useCloudLaunchHold({
	launching,
	stored,
	sessionId,
	binding,
	recheck,
	onSessionCreated,
	onLaunchedInTerminal,
	timeoutMs = PENDING_CLOUD_LAUNCH_TIMEOUT_MS,
}: {
	launching: boolean;
	/** Undefined while the box has not answered, null when it has no such chat. */
	stored: object | null | undefined;
	sessionId: string | null;
	/** The agent binding on the launch's terminal id. */
	binding: { chatSessionId?: string | null } | undefined;
	recheck: () => void;
	onSessionCreated: (sessionId: string) => void;
	onLaunchedInTerminal?: () => void;
	timeoutMs?: number;
}): { expired: boolean } {
	const waiting = launching && stored === null;
	const [expired, setExpired] = useState(false);
	useEffect(() => {
		if (!waiting) return;
		const timer = setTimeout(() => setExpired(true), timeoutMs);
		return () => clearTimeout(timer);
	}, [waiting, timeoutMs]);

	const bound = waiting ? binding : undefined;
	const boundSessionId = bound?.chatSessionId;
	const inTerminal = bound !== undefined && !boundSessionId;
	const follow = useEffectEvent((boundId: string | null | undefined) => {
		if (inTerminal) onLaunchedInTerminal?.();
		else if (boundId === sessionId) recheck();
		else if (boundId) onSessionCreated(boundId);
	});
	useEffect(() => {
		if (inTerminal || boundSessionId) follow(boundSessionId);
	}, [inTerminal, boundSessionId]);

	return { expired: waiting && expired };
}
