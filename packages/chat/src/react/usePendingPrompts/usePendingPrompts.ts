import { useEffect, useMemo, useRef } from "react";
import type { UserContent } from "../../protocol";

/**
 * Sends prompts held until the chat is ready. Each held prompt gets its client
 * id when it is first seen, and is sent with it, so a row keyed by the returned
 * id stays the same row from held to sent.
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
	const ids = useRef(new WeakMap<UserContent[], string>());
	const clientIds = useMemo(
		() =>
			prompts.map((prompt) => {
				let id = ids.current.get(prompt);
				if (!id) {
					id = crypto.randomUUID();
					ids.current.set(prompt, id);
				}
				return id;
			}),
		[prompts],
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
		onSent();
	}, [held, onSent, prompts, ready, sendPrompt, clientIds]);
	return { clientIds };
}
