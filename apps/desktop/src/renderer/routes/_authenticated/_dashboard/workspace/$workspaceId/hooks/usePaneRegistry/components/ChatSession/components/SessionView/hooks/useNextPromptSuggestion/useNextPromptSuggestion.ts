import type { ChatRouter } from "@superset/chat-runtime";
import { createTRPCClient, httpLink } from "@trpc/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { resolveHostServiceHeaders } from "renderer/lib/host-service-auth";
import { useSuggestNextPromptStore } from "renderer/stores/suggest-next-prompt";

export type NextPromptTurn = {
	id: string;
	userMessage: string;
	assistantReply: string;
};

export function useNextPromptSuggestion({
	sessionId,
	hostUrl,
	chatProvider,
	chatModelId,
	ready,
	eligible,
	turn,
}: {
	sessionId: string | undefined;
	hostUrl: string | null | undefined;
	chatProvider: string | undefined;
	chatModelId: string | undefined;
	ready: boolean;
	eligible: boolean;
	turn: NextPromptTurn | null | undefined;
}) {
	const enabled = useSuggestNextPromptStore((state) => state.enabled);
	const provider = chatProvider;
	const modelId = chatModelId;
	const requestRef = useRef<AbortController | null>(null);
	const observed = useRef<{
		sessionId: string;
		openedOnTurnId?: string;
		handledKey?: string;
	} | null>(null);
	const [result, setResult] = useState<{
		sessionId: string;
		turnId: string;
		provider: string;
		modelId?: string;
		text: string;
	} | null>(null);
	const turnId = turn?.id;
	const userMessage = turn?.userMessage;
	const assistantReply = turn?.assistantReply;
	const requestKey = turnId ? `${turnId}:${modelId ?? ""}` : undefined;

	const dismiss = useCallback(() => {
		requestRef.current?.abort();
		setResult(null);
		if (observed.current && requestKey) {
			observed.current.handledKey = requestKey;
		}
	}, [requestKey]);

	useEffect(() => {
		if (!ready || !sessionId) return;
		if (observed.current?.sessionId !== sessionId) {
			// Opening a saved chat should not generate a suggestion for old history.
			observed.current = { sessionId, openedOnTurnId: turnId };
			return;
		}
		if (
			!turnId ||
			turnId === observed.current.openedOnTurnId ||
			!requestKey ||
			!userMessage ||
			!assistantReply ||
			observed.current.handledKey === requestKey ||
			!enabled ||
			!eligible ||
			!hostUrl ||
			!provider
		)
			return;

		const handled = observed.current;

		const controller = new AbortController();
		requestRef.current = controller;
		const timer = window.setTimeout(() => {
			void (async () => {
				try {
					const client = createTRPCClient<ChatRouter>({
						links: [
							httpLink({
								url: `${hostUrl}/chat-v3/trpc`,
								headers: () => resolveHostServiceHeaders(hostUrl),
							}),
						],
					});
					const data = await client.suggestNextPrompt.mutate(
						{ sessionId, turnId, userMessage, assistantReply, modelId },
						{ signal: controller.signal },
					);
					if (controller.signal.aborted) return;
					handled.handledKey = requestKey;
					if (typeof data.suggestion === "string") {
						setResult({
							sessionId,
							turnId,
							provider,
							modelId,
							text: data.suggestion,
						});
					}
				} catch {
					// Suggestions are optional, including on hosts without this endpoint.
				}
			})();
		}, 300);
		return () => {
			window.clearTimeout(timer);
			controller.abort();
		};
	}, [
		ready,
		sessionId,
		turnId,
		requestKey,
		userMessage,
		assistantReply,
		enabled,
		eligible,
		hostUrl,
		provider,
		modelId,
	]);

	const text =
		ready &&
		eligible &&
		enabled &&
		result &&
		result.sessionId === sessionId &&
		result.turnId === turnId &&
		result.provider === provider &&
		result.modelId === modelId
			? result.text
			: undefined;
	return { text, dismiss };
}
