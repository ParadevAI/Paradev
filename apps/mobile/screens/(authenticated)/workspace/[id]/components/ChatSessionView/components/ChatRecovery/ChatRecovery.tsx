import { presetForAnyHarness } from "@superset/chat/core";
import type { ChatSession } from "@superset/chat/react";
import { useRouter } from "expo-router";
import { applySignIn } from "@/screens/(authenticated)/utils/applySignIn";
import { signInAgent } from "@/screens/(authenticated)/utils/signInAgents";
import type { useChatRecovery } from "../../../../hooks/useChatRecovery";
import { latestTurn } from "../../../../hooks/useChatRecovery/utils/turnRecovery";
import { TurnFailureNotice } from "./components/TurnFailureNotice";
import { UsageLimitNotice } from "./components/UsageLimitNotice";
import { useCloudSignIn } from "./hooks/useCloudSignIn";

export function ChatRecovery({
	chat,
	cloud,
	workspaceId,
	onNewChat,
	onChangeModel,
	recovery,
	onPickAccount,
}: {
	chat: ChatSession;
	cloud: boolean;
	workspaceId: string;
	onNewChat?: () => void;
	onChangeModel?: () => void;
	recovery: ReturnType<typeof useChatRecovery>;
	onPickAccount: () => void;
}) {
	const router = useRouter();
	const { session } = chat.snapshot;
	const limit = session?.usageLimit;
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
	const agent = signInAgent(
		session ? presetForAnyHarness(session.harness) : undefined,
	);
	const failedTurn = latestTurn(chat.snapshot);
	const cloudSignIn = useCloudSignIn({
		workspaceId: cloud && failure?.kind === "auth" ? workspaceId : null,
		agent: agent?.id,
		failedAtMs: failedTurn?.completedAtMs ?? failedTurn?.startedAtMs ?? 0,
	});
	if (!limit) {
		if (!failure) return null;
		// An agent the API has no sign-in for is signed in from a terminal, as on a host.
		const inTerminal = !agent && cloudSignIn?.by === "viewer";
		// Saved elsewhere, such as in Settings, so the workspace may not have it yet.
		const savedElsewhere =
			cloudSignIn?.by === "viewer" && cloudSignIn.state !== "needed";
		const { onContinue } = failure;
		return (
			<TurnFailureNotice
				{...failure}
				onContinue={
					onContinue &&
					(() =>
						onContinue(
							savedElsewhere
								? { prepare: () => applySignIn(workspaceId) }
								: undefined,
						))
				}
				label={providerLabel}
				cloudSignIn={inTerminal ? undefined : cloudSignIn}
				onSignIn={
					cloudSignIn && agent
						? () =>
								router.push({
									pathname: "/(authenticated)/settings/agents/[agent]",
									params: { agent: agent.id, workspace: workspaceId },
								})
						: failure.onSignIn
				}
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
