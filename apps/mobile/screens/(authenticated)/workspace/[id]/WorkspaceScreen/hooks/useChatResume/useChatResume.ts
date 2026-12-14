import { useCallback, useEffect, useRef } from "react";
import { type ChatResume, resumeDelayMs } from "../../utils/chatResume";

export interface ResumeChat {
	sessionId: string;
	harness: string;
	harnessSessionId: string;
}

/**
 * Resumes the active chat while `resume` says so, once per chat until it
 * fails or the box says it is live again. A resumed chat can keep its id,
 * so the box is asked again once the resume answers.
 */
export function useChatResume(state: {
	resume: ChatResume;
	sessionId: string | null;
	harness: string | undefined;
	harnessSessionId: string | null;
	/** The host and workspace a resume needs are known. */
	ready: boolean;
	failures: number;
	live: boolean;
	recheck: () => void;
	resumeChat: (chat: ResumeChat) => Promise<void>;
	onFailed: (sessionId: string, error: unknown) => void;
	delayMs?: (failures: number) => number;
}): { retry: () => void } {
	const {
		resume,
		sessionId,
		harness,
		harnessSessionId,
		ready,
		failures,
		live,
	} = state;
	const calls = useRef(state);
	calls.current = state;
	const resumingRef = useRef<string | null>(null);
	const resumedLive = live && resumingRef.current === sessionId;
	useEffect(() => {
		if (resumedLive) resumingRef.current = null;
	}, [resumedLive]);
	useEffect(() => {
		if (resume !== "resuming" || !sessionId || !ready) return;
		if (!harness || !harnessSessionId) return;
		if (resumingRef.current === sessionId) return;
		const delay = (calls.current.delayMs ?? resumeDelayMs)(failures);
		const timer = setTimeout(() => {
			resumingRef.current = sessionId;
			calls.current
				.resumeChat({ sessionId, harness, harnessSessionId })
				.then(() => calls.current.recheck())
				.catch((error: unknown) => {
					resumingRef.current = null;
					calls.current.onFailed(sessionId, error);
				});
		}, delay);
		return () => clearTimeout(timer);
	}, [resume, sessionId, harness, harnessSessionId, ready, failures]);
	const retry = useCallback(() => {
		resumingRef.current = null;
	}, []);
	return { retry };
}
