import { useEffect, useMemo, useRef } from "react";
import type { UserContent } from "../../protocol";

/**
 * Sends prompts held until the chat is ready, each with the client id its held
 * row had. A held queue only grows until it is sent, so an id belongs to a
 * place in the queue, not to a prompt object a store may copy.
 */
export function usePendingPrompts({
	held,
	onSent,
	prompts,
	ready,
	sendPrompt,
}: {
	held: boolean;
	onSent: () => void;
	prompts: UserContent[][];
	ready: boolean;
	sendPrompt: (
		content: UserContent[],
		steer: undefined,
		clientId: string,
	) => unknown;
}): { clientIds: string[] } {
	const ids = useRef<string[]>([]);
	const clientIds = useMemo(() => {
		const next = ids.current.slice(0, prompts.length);
		while (next.length < prompts.length) next.push(crypto.randomUUID());
		ids.current = next;
		return next;
	}, [prompts]);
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
		onSent();
	}, [held, onSent, prompts, ready, sendPrompt, clientIds]);
	return { clientIds };
}
