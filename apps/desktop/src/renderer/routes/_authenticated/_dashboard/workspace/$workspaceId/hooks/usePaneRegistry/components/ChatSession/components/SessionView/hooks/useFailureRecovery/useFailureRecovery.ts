import { useLingui } from "@lingui/react/macro";
import type { SessionClient } from "@superset/chat/client";
import { CONTINUE_PROMPT } from "@superset/chat/core";
import type { SessionConfigOption, UserContent } from "@superset/chat/protocol";
import { toast } from "@superset/ui/sonner";
import { useCallback, useMemo, useRef, useState } from "react";
import type {
	AgentSignIn,
	TurnFailureActions,
} from "../../../../providers/TurnFailureActionsProvider";
import type { AccountSwitch } from "../../../UsageAccountMenu";

const CONTINUE: UserContent[] = [{ type: "text", text: CONTINUE_PROMPT }];

async function needsRestart(client: SessionClient, lostTurnId?: string) {
	const { live, session } = await client.getSession();
	if (!live || session?.status === "dead") return true;
	if (!lostTurnId || session?.status !== "idle") return false;
	// Older hosts report an idle adapter even after Claude has dropped its session.
	const history = await client.getItems({ limit: 32 });
	if (!history.ok) return true;
	const last = history.envelopes.findLast(
		({ event }) =>
			event.type === "turn" ||
			(event.type === "session" && event.session.status === "starting"),
	);
	if (last?.event.type !== "turn" || last.event.turn.id !== lostTurnId)
		return false;
	// A replacement replays the failure card after startup without rerunning its turn.
	return history.envelopes.some(
		({ event }) =>
			(event.type === "item" &&
				event.turnId === lostTurnId &&
				event.item.kind === "user_message") ||
			(event.type === "turn" &&
				event.turn.id === lostTurnId &&
				event.turn.status === "running"),
	);
}

export function useFailureRecovery({
	client,
	accountSwitch,
	blocked,
	canSwitchAgent = false,
	configOptions,
	manualSignIn,
	openAgentSettings,
	agentSignIn,
	lastPrompt,
	onRestartAndContinue,
	onStartNewChat,
	openModelPicker,
	sendPrompt,
	setConfigOption,
}: {
	client?: SessionClient;
	accountSwitch?: AccountSwitch | undefined;
	blocked: boolean;
	canSwitchAgent?: boolean;
	configOptions: SessionConfigOption[] | undefined;
	manualSignIn?: boolean;
	openAgentSettings?: () => void;
	agentSignIn?: AgentSignIn;
	/** Resent after a restart for a sign-in: the agent never ran it. */
	lastPrompt?: UserContent[];
	onRestartAndContinue?:
		| ((prompt: UserContent[]) => Promise<boolean>)
		| undefined;
	onStartNewChat?: (() => Promise<boolean>) | undefined;
	openModelPicker: () => void;
	sendPrompt: (content: UserContent[]) => unknown;
	setConfigOption: (
		configId: string,
		value: string,
		options?: { confirm?: boolean },
	) => Promise<void>;
}) {
	const { t } = useLingui();
	const continueAfterModelPick = useRef(false);
	const [dismissed, setDismissedSet] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const continueTask = useCallback(() => {
		sendPrompt(CONTINUE);
	}, [sendPrompt]);

	const continueAfterFailure = useCallback(
		async (lostTurnId?: string) => {
			const prompt = lostTurnId && lastPrompt ? lastPrompt : CONTINUE;
			try {
				if (
					client &&
					onRestartAndContinue &&
					(await needsRestart(client, lostTurnId))
				) {
					return await onRestartAndContinue(prompt);
				}
				sendPrompt(prompt);
				return true;
			} catch (error) {
				console.warn("[chat] could not continue the conversation", error);
				toast.error(t({ message: "Couldn't reach this workspace's chat." }));
				return false;
			}
		},
		[client, lastPrompt, onRestartAndContinue, sendPrompt, t],
	);

	const onSetConfigOption = useCallback(
		(configId: string, value: string) => {
			const isModel =
				configOptions?.find((option) => option.id === configId)?.category ===
				"model";
			if (!isModel || !continueAfterModelPick.current) {
				void setConfigOption(configId, value);
				return;
			}
			continueAfterModelPick.current = false;
			void setConfigOption(configId, value, { confirm: true }).then(
				continueTask,
				() => undefined,
			);
		},
		[setConfigOption, configOptions, continueTask],
	);
	const onModelPickerOpenChange = useCallback((open: boolean) => {
		if (!open) continueAfterModelPick.current = false;
	}, []);

	const setDismissed = useCallback(
		(turnId: string, next: boolean) =>
			setDismissedSet((previous) => {
				const updated = new Set(previous);
				if (next) updated.add(turnId);
				else updated.delete(turnId);
				return updated;
			}),
		[],
	);
	const canChangeModel =
		(canSwitchAgent && configOptions !== undefined) ||
		configOptions?.some(
			(option) => option.category === "model" && option.options.length > 1,
		) === true;
	const failureActions = useMemo<TurnFailureActions>(
		() => ({
			blocked,
			continueTask,
			...(onRestartAndContinue && client ? { continueAfterFailure } : {}),
			...(canChangeModel
				? {
						changeModel: () => {
							continueAfterModelPick.current = true;
							openModelPicker();
						},
					}
				: {}),
			...(onRestartAndContinue
				? {
						restartAndContinue: () =>
							onRestartAndContinue(lastPrompt ?? CONTINUE),
					}
				: {}),
			...(onStartNewChat ? { startNewChat: onStartNewChat } : {}),
			...(manualSignIn ? { manualSignIn, openAgentSettings } : {}),
			...(agentSignIn ? { agentSignIn } : {}),
			...(accountSwitch ? { accountSwitch } : {}),
			dismissed,
			setDismissed,
		}),
		[
			blocked,
			continueTask,
			client,
			continueAfterFailure,
			canChangeModel,
			openModelPicker,
			onRestartAndContinue,
			lastPrompt,
			onStartNewChat,
			manualSignIn,
			openAgentSettings,
			agentSignIn,
			accountSwitch,
			dismissed,
			setDismissed,
		],
	);
	return { failureActions, onSetConfigOption, onModelPickerOpenChange };
}
