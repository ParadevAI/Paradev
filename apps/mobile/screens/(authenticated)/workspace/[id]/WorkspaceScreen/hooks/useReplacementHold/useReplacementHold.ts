import { useLingui } from "@lingui/react/macro";
import { prefetchChatSession } from "@superset/chat/react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	type ChatHost,
	createChatSessionClient,
	getChatTransport,
} from "@/lib/chat";
import { replacementStep } from "./utils/replacementStep";

const POLL_MS = 500;
const WARM_TIMEOUT_MS = 2_000;
const REPLACEMENT_TIMEOUT_MS = 30_000;

/** Holds a finished chat on screen until its replacement has started, as desktop does. */
export function useReplacementHold(
	hostUrl: string | null,
	host: ChatHost | null,
): (replacement: string) => Promise<boolean> {
	const { t } = useLingui();
	const stopped = t({
		message: "The agent stopped while resuming the conversation.",
	});
	// The host object is rebuilt on every workspace poll; that must not restart the warm.
	const hostRef = useRef(host);
	hostRef.current = host;
	const [held, setHeld] = useState<{
		replacement: string;
		resolve: (open: boolean) => void;
		reject: (error: Error) => void;
	} | null>(null);
	const heldRef = useRef(held);
	heldRef.current = held;
	useEffect(() => () => heldRef.current?.resolve(false), []);
	const { data } = useQuery({
		queryKey: ["chat-replacement", hostUrl, held?.replacement],
		queryFn:
			held && hostUrl
				? () =>
						getChatTransport(hostUrl).getSession({
							sessionId: held.replacement,
						})
				: skipToken,
		refetchInterval: (query) =>
			replacementStep(query.state.data) === "wait" ? POLL_MS : false,
	});
	useEffect(() => {
		const host = hostRef.current;
		if (!held || !hostUrl || !host) return;
		let current = true;
		const settle = (error?: Error) => {
			if (!current) return;
			setHeld(null);
			if (error) held.reject(error);
			else held.resolve(true);
		};
		const step = replacementStep(data);
		if (step === "dead") {
			settle(new Error(data?.lastError ?? stopped));
		} else if (step === "ready") {
			const client = createChatSessionClient({
				sessionId: held.replacement,
				host,
				hostUrl,
			});
			void Promise.race([
				prefetchChatSession(client).catch(() => false),
				new Promise((resolve) => setTimeout(resolve, WARM_TIMEOUT_MS)),
			]).then(() => {
				client.close();
				settle();
			});
		}
		const timer =
			step === "wait" ? setTimeout(settle, REPLACEMENT_TIMEOUT_MS) : undefined;
		return () => {
			current = false;
			clearTimeout(timer);
		};
	}, [held, data, hostUrl, stopped]);
	return useCallback(
		(replacement: string) =>
			new Promise<boolean>((resolve, reject) => {
				heldRef.current?.resolve(false);
				setHeld({ replacement, resolve, reject });
			}),
		[],
	);
}
