import { useLingui } from "@lingui/react/macro";
import { CONTINUE_PROMPT } from "@superset/chat/core";
import { isUsageLimitMessage } from "@superset/chat/protocol";
import type { ChatSession } from "@superset/chat/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { useChatRecovery } from "../../../../hooks/useChatRecovery";
import { UsageLimitNotice } from "./components/UsageLimitNotice";

export function ChatRecovery({
	chat,
	recovery,
	onPickAccount,
}: {
	chat: ChatSession;
	recovery: ReturnType<typeof useChatRecovery>;
	onPickAccount: () => void;
}) {
	const { t } = useLingui();
	const { session, turns } = chat.snapshot;
	const limit = session?.usageLimit;
	const { disabled, busy, available, accountsError, onRefresh, onRespond } =
		recovery;
	const [retried, setRetried] = useState<string>();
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
			<Button
				variant="secondary"
				className="h-auto min-h-11 self-start"
				onPress={() => {
					setRetried(latest.id);
					chat.sendPrompt([{ type: "text", text: CONTINUE_PROMPT }]);
				}}
			>
				<Text>{t({ message: "Continue" })}</Text>
			</Button>
		);
	}

	return (
		<UsageLimitNotice
			limit={limit}
			defaultName={available?.defaultName}
			accountsError={accountsError}
			onRefresh={onRefresh}
			busy={busy}
			disabled={disabled}
			onRespond={onRespond}
			onSwitch={available?.choices.length ? onPickAccount : undefined}
		/>
	);
}
