import { useLingui } from "@lingui/react/macro";
import { CONTINUE_PROMPT, presetForAnyHarness } from "@superset/chat/core";
import { isUsageLimitMessage } from "@superset/chat/protocol";
import type { ChatSession } from "@superset/chat/react";
import { useQuery } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useRef, useState } from "react";
import { Alert, Pressable } from "react-native";
import { Text } from "@/components/ui/text";
import { errorCopy } from "@/lib/errors";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import { UsageLimitNotice } from "./components/UsageLimitNotice";

export function ChatRecovery({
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
	const { session, turns } = chat.snapshot;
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
	const [retried, setRetried] = useState<string>();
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
	if (!limit) {
		if (disabled || !turns.size || session?.queuePaused) return null;
		const latest = [...turns.values()].at(-1);
		if (
			!latest ||
			latest.status !== "failed" ||
			latest.id === retried ||
			(latest.error?.kind ?? "unknown") !== "unknown"
		)
			return null;
		const message = latest.error?.message ?? "";
		if (message !== "Internal error" && !isUsageLimitMessage(message))
			return null;
		return (
			<Pressable
				accessibilityRole="button"
				className="bg-secondary min-h-11 self-start justify-center rounded-full px-4"
				onPress={() => {
					setRetried(latest.id);
					chat.sendPrompt([{ type: "text", text: CONTINUE_PROMPT }]);
				}}
			>
				<Text className="text-sm font-semibold">
					{t({ message: "Continue" })}
				</Text>
			</Pressable>
		);
	}
	const unsupported =
		accounts.error instanceof TRPCClientError &&
		accounts.error.data?.code === "NOT_FOUND";
	return (
		<UsageLimitNotice
			limit={limit}
			providerLabel={providerLabel}
			accounts={canSwitch ? accounts.data : null}
			accountsError={
				!canSwitch
					? undefined
					: unsupported
						? t({ message: "This host needs an update" })
						: accounts.isError
							? t({ message: "Could not load your agent accounts." })
							: undefined
			}
			onRefresh={() => void accounts.refetch()}
			busy={busy}
			disabled={disabled}
			onRespond={(action) =>
				void run(
					action === "resume"
						? t({ message: "Could not resume" })
						: t({ message: "Something went wrong. Please try again." }),
					() => chat.respondToUsageLimit(action),
				)
			}
			onSwitch={(key) =>
				void run(t({ message: "Couldn't switch the account" }), async () => {
					try {
						const restarted = await getHostServiceClientByUrl(
							hostUrl,
						).usage.switchChatAccount.mutate({ ...input, key });
						if (!restarted) {
							const accountLabel = accounts.data?.choices.find(
								(a) => a.key === key,
							)?.name;
							Alert.alert(
								t({ message: "Could not resume the chat" }),
								accountLabel
									? t({
											message: `New ${providerLabel} agents will use ${accountLabel}.`,
										})
									: undefined,
							);
						}
					} finally {
						void accounts.refetch();
					}
				})
			}
		/>
	);
}
