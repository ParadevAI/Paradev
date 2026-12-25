import { useLingui } from "@lingui/react/macro";
import { presetForAnyHarness } from "@superset/chat/core";
import type { UsageLimitAction } from "@superset/chat/protocol";
import type { ChatSession } from "@superset/chat/react";
import { useQuery } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useRef, useState } from "react";
import { Alert } from "react-native";
import { errorCopy } from "@/lib/errors";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";

export function useChatRecovery({
	chat,
	sessionId,
	hostUrl,
	blocked,
}: {
	chat: ChatSession;
	sessionId: string;
	hostUrl: string;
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
		queryFn: () =>
			getHostServiceClientByUrl(hostUrl).usage.chatAccounts.query(input),
		retry: false,
		gcTime: 0,
	});
	const pending = useRef(false);
	const [busy, setBusy] = useState(false);
	const run = async (title: string, task: () => Promise<void>) => {
		if (disabled || pending.current) return;
		pending.current = true;
		setBusy(true);
		try {
			await task();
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
		void run(t({ message: "Couldn't switch the account" }), async () => {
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
	return {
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
				() => chat.respondToUsageLimit(action),
			),
	};
}
