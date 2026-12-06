import { useEffect, useEffectEvent, useState } from "react";
import { PENDING_CLOUD_LAUNCH_TIMEOUT_MS } from "../../../../../../constants";

export function useCloudLaunchHold({
	launching,
	stored,
	sessionId,
	binding,
	onLaunchMoved,
	onLaunchedInTerminal,
	timeoutMs = PENDING_CLOUD_LAUNCH_TIMEOUT_MS,
}: {
	launching: boolean;
	/** Undefined until the box answers; `session: null` until it makes the chat. */
	stored: { session?: unknown } | null | undefined;
	sessionId: string | null;
	binding: { chatSessionId?: string | null } | undefined;
	onLaunchMoved?: (sessionId: string) => void;
	onLaunchedInTerminal?: () => void;
	timeoutMs?: number;
}): { awaiting: boolean; expired: boolean } {
	const awaiting = launching && stored !== undefined && !stored?.session;
	const [expired, setExpired] = useState(false);
	useEffect(() => {
		if (!awaiting) return;
		const timer = setTimeout(() => setExpired(true), timeoutMs);
		return () => {
			clearTimeout(timer);
			setExpired(false);
		};
	}, [awaiting, timeoutMs]);

	const bound = awaiting ? binding : undefined;
	const boundSessionId = bound?.chatSessionId;
	const inTerminal = bound !== undefined && !boundSessionId;
	const follow = useEffectEvent(() => {
		if (inTerminal) onLaunchedInTerminal?.();
		else if (boundSessionId && boundSessionId !== sessionId)
			onLaunchMoved?.(boundSessionId);
	});
	useEffect(() => {
		if (inTerminal || boundSessionId) follow();
	}, [inTerminal, boundSessionId]);

	return { awaiting, expired: awaiting && expired };
}
