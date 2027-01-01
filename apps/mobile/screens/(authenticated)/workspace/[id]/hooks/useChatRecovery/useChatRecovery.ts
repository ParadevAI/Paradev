import { useLingui } from "@lingui/react/macro";
import {
	continuePrompt,
	deriveQueuedPrompts,
	presetForAnyHarness,
} from "@superset/chat/core";
import type { UsageLimitAction } from "@superset/chat/protocol";
import type { ChatSession } from "@superset/chat/react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { randomUUID } from "expo-crypto";
import { useRef, useState } from "react";
import { Alert } from "react-native";
import {
	type ChatHost,
	createChatSessionClient,
	getChatTransport,
} from "@/lib/chat";
import { errorCopy } from "@/lib/errors";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";

import {
	latestFailure,
	latestTurn,
	loginCommand,
	recoveryPrompt,
	restartAgent,
} from "./utils/turnRecovery";

export function useChatRecovery({
	chat,
	host,
	sessionId,
	hostUrl,
	workspaceId,
	onOpenSession,
	blocked,
}: {
	chat: ChatSession;
	host: ChatHost;
	sessionId: string;
	hostUrl: string | null;
	workspaceId: string;
	onOpenSession: (id: string) => void;
	blocked: boolean;
}) {
	const { t } = useLingui();
	const session = chat.snapshot.session;
	const limit = session?.usageLimit;
	const provider = session && presetForAnyHarness(session.harness);
	const providerLabel =
		provider === "claude"
			? "Claude Code"
			: provider === "codex"
				? "Codex"
				: undefined;
	const input = { sessionId, hitAtMs: limit?.hitAtMs ?? 0 };
	const disabled =
		blocked ||
		chat.status !== "ready" ||
		chat.connection !== "open" ||
		chat.outbox.length > 0;
	const canSwitch =
		!!providerLabel &&
		!session?.backgroundTasks?.length &&
		!!session?.harnessSessionId;
	const accounts = useQuery({
		queryKey: ["chatAccounts", hostUrl, sessionId, limit?.hitAtMs],
		enabled: !!limit && canSwitch && !disabled,
		queryFn: hostUrl
			? () => getHostServiceClientByUrl(hostUrl).usage.chatAccounts.query(input)
			: skipToken,
		retry: false,
		gcTime: 0,
	});
	const pending = useRef(false);
	const recoveryAttempt = useRef<{ key: string; commandId: string } | null>(
		null,
	);
	const [busy, setBusy] = useState(false);
	const run = async (
		title: string,
		task: (hostUrl: string) => Promise<void>,
	) => {
		if (disabled || hostUrl === null || pending.current) return;
		pending.current = true;
		setBusy(true);
		try {
			await task(hostUrl);
		} catch (cause) {
			Alert.alert(title, errorCopy(cause));
		} finally {
			pending.current = false;
			setBusy(false);
		}
	};
	const available = canSwitch && !accounts.isError ? accounts.data : null;
	const unsupported =
		accounts.error instanceof TRPCClientError &&
		accounts.error.data?.code === "NOT_FOUND";
	function switchAccount(hitAtMs: number, key: string) {
		const choice = available?.choices.find((a) => a.key === key);
		if (!choice || limit?.hitAtMs !== hitAtMs || !providerLabel) return;
		const accountLabel = choice.name;
		void run(t({ message: "Couldn't switch the account" }), async (hostUrl) => {
			try {
				const restarted = await getHostServiceClientByUrl(
					hostUrl,
				).usage.switchChatAccount.mutate({ ...input, key });
				if (!restarted)
					Alert.alert(
						t({ message: "Could not resume the chat" }),
						t({
							message: `New ${providerLabel} agents will use ${accountLabel}.`,
						}),
					);
			} finally {
				void accounts.refetch();
			}
		});
	}
	const [dismissed, setDismissed] = useState<string>();
	const failure =
		disabled || chat.history !== "loaded"
			? undefined
			: latestFailure(chat.snapshot, dismissed);
	const latest = failure?.turn;
	const kind = failure?.kind;
	const restart =
		kind === "auth" || kind === "crashed" || kind === "session_lost";
	const canRestart =
		!restart ||
		(!session?.backgroundTasks?.length &&
			deriveQueuedPrompts(chat.snapshot).length === 0);
	const onContinue = ({
		prepare,
	}: {
		/** Runs before the agent restarts; the chat does not resume when it fails. */
		prepare?: () => Promise<void>;
	} = {}) => {
		if (!latest || !kind) return;
		void run(t({ message: "Could not resume the chat" }), async (hostUrl) => {
			await prepare?.();
			if (!restart) {
				chat.sendPrompt(continuePrompt());
				setDismissed(latest.id);
				return;
			}
			const key = JSON.stringify([
				hostUrl,
				sessionId,
				latest.id,
				chat.snapshot.cursor,
			]);
			if (recoveryAttempt.current?.key !== key)
				recoveryAttempt.current = { key, commandId: randomUUID() };
			const next = await restartAgent({
				transport: getChatTransport(hostUrl),
				clientFor: (id) =>
					createChatSessionClient({ sessionId: id, host, hostUrl }),
				sessionId,
				workspaceId,
				commandId: recoveryAttempt.current.commandId,
				onRejected: () => {
					recoveryAttempt.current = null;
				},
				content: recoveryPrompt(chat.snapshot, latest.id),
				snapshot: chat.snapshot,
			});
			if (!next) {
				Alert.alert(t({ message: "Could not resume the chat" }));
				return;
			}
			onOpenSession(next);
		});
	};
	const onSignIn = () => {
		if (!session || kind !== "auth") return;
		void run(t({ message: "Could not start session" }), async (hostUrl) => {
			const { terminalId } = await getHostServiceClientByUrl(
				hostUrl,
			).terminal.createSession.mutate({
				workspaceId,
				initialCommand: loginCommand(
					session.harness,
					latest?.error?.loginCommand,
				),
			});
			onOpenSession(terminalId);
		});
	};
	return {
		failure:
			kind && latest
				? {
						kind,
						onSignIn,
						onDismiss: () => setDismissed(latest.id),
						onContinue: canRestart ? onContinue : undefined,
					}
				: null,
		available,
		providerLabel,
		switchAccount,
		disabled,
		busy,
		accountsError: !canSwitch
			? undefined
			: unsupported
				? t({ message: "This host needs an update" })
				: accounts.isError
					? t({ message: "Could not load your agent accounts." })
					: undefined,
		onRefresh: () => void accounts.refetch(),
		onRespond: (action: UsageLimitAction) =>
			void run(
				action === "resume"
					? t({ message: "Could not resume" })
					: t({ message: "Something went wrong. Please try again." }),
				async () => {
					const turn = latestTurn(chat.snapshot);
					await chat.respondToUsageLimit(action);
					if (action === "dismiss" && turn) setDismissed(turn.id);
				},
			),
	};
}
