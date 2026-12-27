import { useCallback, useEffect, useEffectEvent, useState } from "react";
import type { ChatLiveness } from "../useChatLiveness";

export const MAX_RESUMES = 3;

export function resumeDelayMs(attempts: number): number {
	return attempts === 0 ? 0 : 1_000 * 2 ** (attempts - 1);
}

export interface ChatRecovery {
	/** Prompts wait: the chat is checked or resumed. */
	holding: boolean;
	stopped: { resumable: boolean; detail: string | undefined } | null;
	resume: () => void;
}

/**
 * Desktop AcpChatPane's rule: a chat the box stopped, that no person closed,
 * resumes a few times with backoff. Then, or when a person closed it, it stays
 * stopped until Resume.
 */
export function useChatRecovery({
	check,
	checking,
	recheck,
	resume,
	describe,
	delayMs = resumeDelayMs,
}: {
	check: ChatLiveness | undefined;
	checking: boolean;
	recheck: () => void;
	/** Resolves once the chat, or the chat that replaces it, has started. */
	resume: (chat: {
		harness: string;
		harnessSessionId: string;
	}) => Promise<void>;
	describe: (error: unknown) => string;
	delayMs?: (attempts: number) => number;
}): ChatRecovery {
	const session = check?.session ?? null;
	const stopped = session !== null && check?.live === false;
	const harness = session?.harness;
	const harnessSessionId = session?.harnessSessionId ?? null;
	const automatic =
		stopped && session.closedByUser !== true && harnessSessionId !== null;
	const [attempts, setAttempts] = useState(0);
	const [resuming, setResuming] = useState(false);
	const [error, setError] = useState<string | null>(null);
	if (check?.live && attempts !== 0) setAttempts(0);

	const start = useCallback(() => {
		if (!harness || !harnessSessionId) return;
		setResuming(true);
		setAttempts((count) => count + 1);
		resume({ harness, harnessSessionId })
			.then(
				() => setError(null),
				(cause: unknown) => setError(describe(cause)),
			)
			.finally(() => {
				setResuming(false);
				recheck();
			});
	}, [harness, harnessSessionId, resume, describe, recheck]);

	const due = automatic && !checking && !resuming && attempts < MAX_RESUMES;
	const startDue = useEffectEvent(start);
	useEffect(() => {
		if (!due) return;
		const timer = setTimeout(startDue, delayMs(attempts));
		return () => clearTimeout(timer);
	}, [due, attempts, delayMs]);

	const resumeNow = useCallback(() => {
		setAttempts(0);
		start();
	}, [start]);

	const holding = checking || resuming || due;
	return {
		holding,
		stopped:
			stopped && !holding
				? {
						resumable: harnessSessionId !== null,
						detail: error ?? check?.lastError,
					}
				: null,
		resume: resumeNow,
	};
}
