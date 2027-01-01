import type { ChatSession } from "@superset/chat/react";
import type { useChatRecovery } from "../../../../hooks/useChatRecovery";
import { TurnFailureNotice } from "./components/TurnFailureNotice";
import { UsageLimitNotice } from "./components/UsageLimitNotice";

export function ChatRecovery({
	chat,
	cloud,
	onNewChat,
	onChangeModel,
	recovery,
	onPickAccount,
}: {
	chat: ChatSession;
	cloud: boolean;
	onNewChat?: () => void;
	onChangeModel?: () => void;
	recovery: ReturnType<typeof useChatRecovery>;
	onPickAccount: () => void;
}) {
	const limit = chat.snapshot.session?.usageLimit;
	const {
		disabled,
		busy,
		available,
		accountsError,
		onRefresh,
		onRespond,
		failure,
		providerLabel,
	} = recovery;
	if (!limit) {
		if (!failure) return null;
		return (
			<TurnFailureNotice
				{...failure}
				label={providerLabel}
				cloud={cloud && !recovery.workspaceSignIn}
				busy={busy}
				onChangeModel={onChangeModel}
				onNewChat={onNewChat}
			/>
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
