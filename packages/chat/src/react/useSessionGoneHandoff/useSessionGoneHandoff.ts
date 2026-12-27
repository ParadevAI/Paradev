import { useCallback, useEffect, useRef, useState } from "react";
import type { UserContent } from "../../protocol";

const HANDOFF_WINDOW_MS = 60_000;

type Hold = { sessionId: string; at: number };

export function useSessionGoneHandoff({
	sessionId,
	checking,
	checkedAt,
	recheck,
	onQueuePrompt,
	now = Date.now,
}: {
	sessionId: string | null;
	checking: boolean;
	checkedAt: number;
	recheck: () => void;
	onQueuePrompt: (content: UserContent[]) => void;
	now?: () => number;
}): {
	holding: boolean;
	onSessionGone: (prompts: UserContent[][]) => boolean;
} {
	const [hold, setHold] = useState<Hold | null>(null);
	const holdRef = useRef<Hold | null>(null);
	const lastHandoff = useRef<Hold | null>(null);

	const onSessionGone = useCallback(
		(prompts: UserContent[][]) => {
			if (!sessionId) return false;
			if (holdRef.current?.sessionId === sessionId) {
				for (const prompt of prompts) onQueuePrompt(prompt);
				return true;
			}
			const at = now();
			const last = lastHandoff.current;
			if (last?.sessionId === sessionId && at - last.at < HANDOFF_WINDOW_MS) {
				return false;
			}
			const next = { sessionId, at };
			lastHandoff.current = next;
			holdRef.current = next;
			for (const prompt of prompts) onQueuePrompt(prompt);
			setHold(next);
			recheck();
			return true;
		},
		[sessionId, recheck, now, onQueuePrompt],
	);

	useEffect(() => {
		if (!hold) return;
		const answered = !checking && checkedAt >= hold.at;
		if (hold.sessionId === sessionId && !answered) return;
		holdRef.current = null;
		setHold(null);
	}, [hold, checking, checkedAt, sessionId]);

	return { holding: hold?.sessionId === sessionId, onSessionGone };
}
