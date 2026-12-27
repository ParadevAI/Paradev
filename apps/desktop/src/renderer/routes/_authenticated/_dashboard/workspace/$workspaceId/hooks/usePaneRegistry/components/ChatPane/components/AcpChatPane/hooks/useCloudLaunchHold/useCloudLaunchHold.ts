import { useEffect, useEffectEvent, useState } from "react";
import {
	PENDING_CLOUD_LAUNCH_NO_ANSWER_TIMEOUT_MS,
	PENDING_CLOUD_LAUNCH_TIMEOUT_MS,
} from "../../../../../../constants";

export function useCloudLaunchHold({
	launching,
	stored,
	sessionId,
	binding,
	terminalListed,
	recheck,
	onLaunchMoved,
	onLaunchedInTerminal,
	timeoutMs = PENDING_CLOUD_LAUNCH_TIMEOUT_MS,
	noAnswerTimeoutMs = PENDING_CLOUD_LAUNCH_NO_ANSWER_TIMEOUT_MS,
}: {
	launching: boolean;
	/** Undefined until the box answers; `session: null` until it makes the chat. */
	stored: { session?: unknown } | null | undefined;
	sessionId: string | null;
	binding: { chatSessionId?: string | null } | undefined;
	/** The launch's terminal id is in the box's terminal list. */
	terminalListed: boolean;
	recheck: () => void;
	onLaunchMoved?: (sessionId: string) => void;
	onLaunchedInTerminal?: () => void;
	timeoutMs?: number;
	noAnswerTimeoutMs?: number;
}): { awaiting: boolean; expired: boolean } {
	const awaiting = launching && !stored?.session;
	const answered = stored !== undefined;
	const [expired, setExpired] = useState(false);
	const expire = useEffectEvent(() => {
		setExpired(true);
		recheck();
	});
	useEffect(() => {
		if (!awaiting) return;
		const timer = setTimeout(expire, answered ? timeoutMs : noAnswerTimeoutMs);
		return () => {
			clearTimeout(timer);
			setExpired(false);
		};
	}, [awaiting, answered, timeoutMs, noAnswerTimeoutMs]);

	const boundSessionId = awaiting ? binding?.chatSessionId : undefined;
	const inTerminal =
		awaiting && !boundSessionId && (terminalListed || binding !== undefined);
	const follow = useEffectEvent(() => {
		if (inTerminal) onLaunchedInTerminal?.();
		else if (boundSessionId === sessionId) recheck();
		else if (boundSessionId) onLaunchMoved?.(boundSessionId);
	});
	useEffect(() => {
		if (inTerminal || boundSessionId) follow();
	}, [inTerminal, boundSessionId]);

	return { awaiting, expired: awaiting && expired };
}
