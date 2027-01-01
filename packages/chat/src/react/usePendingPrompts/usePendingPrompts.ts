import { useCallback, useEffect, useMemo, useRef } from "react";
import type { UserContent } from "../../protocol";

/**
 * Sends prompts held until the chat is ready, each with the client id its held
 * row had. An id belongs to a place in the queue until the queue is sent, so a
 * store that copies the prompts or empties the queue for a moment keeps it. A
 * prompt handed back from a failed send keeps the id of its outbox row.
 */
export function usePendingPrompts({
	held,
	mintId = () => crypto.randomUUID(),
	onSent,
	prompts,
	ready,
	sendPrompt,
}: {
	held: boolean;
	/** Makes the client ids. React Native has no `crypto.randomUUID`, so it passes its own. */
	mintId?: () => string;
	onSent: () => void;
	prompts: UserContent[][];
	ready: boolean;
	sendPrompt: (
		content: UserContent[],
		steer: undefined,
		clientId: string,
	) => unknown;
}): {
	clientIds: string[];
	keepClientId: (content: UserContent[], clientId: string) => void;
} {
	const ids = useRef<string[]>([]);
	const mintIdRef = useRef(mintId);
	mintIdRef.current = mintId;
	const kept = useRef(new WeakMap<UserContent[], string>());
	const clientIds = useMemo(() => {
		const next = prompts.map(
			(prompt, index) =>
				kept.current.get(prompt) ?? ids.current[index] ?? mintIdRef.current(),
		);
		ids.current = [...next, ...ids.current.slice(next.length)];
		return next;
	}, [prompts]);
	const keepClientId = useCallback(
		(content: UserContent[], clientId: string) => {
			kept.current.set(content, clientId);
		},
		[],
	);
	const sent = useRef(false);
	useEffect(() => {
		if (prompts.length === 0) {
			sent.current = false;
			return;
		}
		if (held || !ready || sent.current) return;
		sent.current = true;
		prompts.forEach((prompt, index) => {
			sendPrompt(prompt, undefined, clientIds[index] as string);
		});
		ids.current = [];
		onSent();
	}, [held, onSent, prompts, ready, sendPrompt, clientIds]);
	return { clientIds, keepClientId };
}
