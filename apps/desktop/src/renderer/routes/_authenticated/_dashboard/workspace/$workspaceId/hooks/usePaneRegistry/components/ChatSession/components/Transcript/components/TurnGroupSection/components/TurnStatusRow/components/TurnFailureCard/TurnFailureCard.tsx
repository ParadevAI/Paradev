import { Trans, useLingui } from "@lingui/react/macro";
import {
	isUsageLimitMessage,
	sessionFailureKind,
	type TurnError,
} from "@superset/chat/protocol";
import { Button } from "@superset/ui/button";
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import { useRouter } from "@tanstack/react-router";
import {
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { ActionCard } from "../../../../../../../../../ActionCard";
import { ActionCardDetails } from "../../../../../../../../../ActionCardDetails";
import { ActionCardMenu } from "../../../../../../../../../ActionCardMenu";
import { useChatPaneActions } from "../../../../../../../../providers/ChatPaneActionsProvider";
import { useTurnFailureActions } from "../../../../../../../../providers/TurnFailureActionsProvider";
import {
	type AccountSwitch,
	UsageAccountMenu,
} from "../../../../../../../UsageAccountMenu";
import { AgentSignInDialog } from "./components/AgentSignInDialog";
import { CopyErrorItem } from "./components/CopyErrorItem";
import { SignInCommand } from "./components/SignInCommand";
import {
	FAILURE_ACTIONS,
	FAILURE_TITLES,
	type FailureAction,
	MANUAL_SIGN_IN_ACTIONS,
	MANUAL_SIGN_IN_TITLE,
	TONES,
} from "./constants";

type Running = "continue" | "restart" | "new_chat";

type ActionButton = {
	label: ReactNode;
	onClick: () => void;
	disabled: boolean;
	expanded?: boolean;
};

export function TurnFailureCard({
	error,
	latest,
	turnId,
}: {
	error: TurnError | undefined;
	latest: boolean;
	turnId: string;
}) {
	const { i18n, t } = useLingui();
	const actions = useTurnFailureActions();
	const { workspaceId } = useChatPaneActions();
	const router = useRouter({ warn: false });
	const sessionFailure = sessionFailureKind(error);
	const hostKind = sessionFailure ?? error?.kind ?? "unknown";
	const kind =
		hostKind === "unknown" && isUsageLimitMessage(error?.message ?? "")
			? "usage_limit"
			: hostKind;
	const limit = kind === "usage_limit";
	const tone = TONES[limit ? "limit" : "failure"];
	const manualSignIn = kind === "auth" && actions?.manualSignIn === true;
	const text = [error?.message, error?.detail].filter(Boolean).join("\n\n");
	const [expanded, setExpanded] = useState(false);
	const [clamped, setClamped] = useState(false);
	const [signingIn, setSigningIn] = useState(false);
	const [signInOpen, setSignInOpen] = useState(false);
	const [running, setRunning] = useState<Running | null>(null);
	const [newChatFailed, setNewChatFailed] = useState(false);
	const textRef = useRef<HTMLSpanElement>(null);
	const blocked = actions?.blocked ?? true;
	const dismissed = actions?.dismissed.has(turnId) === true;

	useLayoutEffect(() => {
		const node = textRef.current;
		if (!node || dismissed) return;
		const measure = () => setClamped(node.scrollHeight > node.clientHeight + 1);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(node);
		return () => observer.disconnect();
	}, [dismissed]);

	useEffect(() => {
		if (!blocked) setRunning(null);
	}, [blocked]);

	const recovery = latest ? actions : null;
	const restart = kind === "auth" ? recovery?.restartAndContinue : undefined;
	const offeredSignIn =
		restart && !manualSignIn ? recovery?.agentSignIn : undefined;
	const agentSignIn =
		offeredSignIn?.mode === "command" && error?.loginCommand
			? { ...offeredSignIn, command: error.loginCommand }
			: offeredSignIn;
	const label = agentSignIn?.label;
	const title = label
		? t({ message: `Sign in to ${label}` })
		: i18n._(manualSignIn ? MANUAL_SIGN_IN_TITLE : FAILURE_TITLES[kind]);

	if (actions && dismissed) {
		return (
			<button
				aria-expanded={false}
				className="flex w-full max-w-[36rem] items-center gap-1.5 py-0.5 text-left font-sans text-muted-foreground text-xs transition-colors hover:text-foreground"
				data-turn-failure={kind}
				onClick={() => actions.setDismissed(turnId, false)}
				type="button"
			>
				<tone.Icon className={cn("size-3.5 shrink-0", tone.collapsedIcon)} />
				<span className="shrink-0 font-medium">{title}</span>
				{error?.message && (
					<span className="min-w-0 truncate">{error.message}</span>
				)}
			</button>
		);
	}

	const continueTask = () => {
		if (!recovery || running !== null) return;
		if (kind === "auth" && recovery.restartAndContinue) {
			setRunning("restart");
			void recovery.restartAndContinue().then((started) => {
				if (!started) setRunning(null);
			});
			return;
		}
		setRunning("continue");
		if (!recovery.continueAfterFailure) {
			recovery.continueTask();
			return;
		}
		void recovery
			.continueAfterFailure(sessionFailure ? turnId : undefined)
			.then((started) => {
				if (!started) setRunning(null);
			});
	};
	const startNewChat = (start: () => Promise<boolean>) => {
		setRunning("new_chat");
		setNewChatFailed(false);
		void start().then((started) => {
			if (started) return;
			setRunning(null);
			setNewChatFailed(true);
		});
	};
	const changeModel = recovery?.changeModel;
	const newChat = recovery?.startNewChat;
	const buttons: Record<FailureAction, ActionButton | null> | null = recovery
		? {
				continue:
					kind === "session_lost" && !recovery.continueAfterFailure
						? null
						: {
								label:
									running === "continue" ? (
										<Trans>Continuing…</Trans>
									) : running === "restart" ? (
										<Trans>Restarting the agent…</Trans>
									) : (
										<Trans>Continue</Trans>
									),
								disabled: blocked || running !== null,
								onClick: continueTask,
							},
				change_model: changeModel
					? {
							label: <Trans>Change model</Trans>,
							disabled: blocked,
							onClick: changeModel,
						}
					: null,
				sign_in: label
					? {
							label: <Trans>Sign in</Trans>,
							disabled: false,
							onClick: () => setSignInOpen(true),
						}
					: {
							label: <Trans>Sign in</Trans>,
							disabled: false,
							expanded: signingIn,
							onClick: () => setSigningIn((open) => !open),
						},
				switch_account: {
					label: <Trans>Switch account</Trans>,
					disabled: false,
					onClick: () =>
						void router?.navigate({
							to: "/settings/agents",
							search: workspaceId ? { workspaceId } : {},
						}),
				},
				agent_settings: recovery.openAgentSettings
					? {
							label: <Trans>Agent settings</Trans>,
							disabled: false,
							onClick: recovery.openAgentSettings,
						}
					: null,
				new_chat: newChat
					? {
							label:
								running === "new_chat" ? (
									<Trans>Starting a new chat…</Trans>
								) : (
									<Trans>Start a new chat</Trans>
								),
							disabled: blocked || running === "new_chat",
							onClick: () => startNewChat(newChat),
						}
					: null,
			}
		: null;
	const offeredSwitch = limit ? recovery?.accountSwitch : undefined;
	const onSwitch = offeredSwitch?.onSwitch;
	const accountSwitch: AccountSwitch | undefined = offeredSwitch && {
		...offeredSwitch,
		onSwitch:
			onSwitch &&
			((setAccount) => onSwitch(setAccount, { stoppedByLimit: true })),
	};
	const offered = buttons
		? (manualSignIn ? MANUAL_SIGN_IN_ACTIONS : FAILURE_ACTIONS[kind]).flatMap(
				(action) => {
					const button = buttons[action];
					if (accountSwitch && action === "switch_account") return [];
					return button ? [{ action, ...button }] : [];
				},
			)
		: [];

	const runningAction = running === "new_chat" ? "new_chat" : "continue";
	const main =
		(running && offered.find(({ action }) => action === runningAction)) ||
		(accountSwitch ? undefined : offered[0]);
	const others = offered.filter((button) => button !== main);
	const messageShown = !limit && !manualSignIn;
	const details = messageShown && !clamped ? error?.detail : text;

	return (
		<ActionCard
			data-turn-failure={kind}
			role={limit ? "status" : "alert"}
			icon={<tone.Icon className={cn("size-5", tone.icon)} />}
			title={title}
			description={
				limit ? (
					<Trans>Wait for the limit to reset, or switch account</Trans>
				) : manualSignIn ? (
					<Trans>
						Manual mode is on. Sign it in with your script, then continue.
					</Trans>
				) : (
					error?.message && (
						<span className="line-clamp-2" ref={textRef}>
							{error.message}
						</span>
					)
				)
			}
			actions={
				<>
					<ActionCardMenu>
						{others.map((button) => (
							<DropdownMenuItem
								disabled={
									button.disabled || (!!sessionFailure && running !== null)
								}
								key={button.action}
								onSelect={button.onClick}
							>
								{button.label}
							</DropdownMenuItem>
						))}
						{others.length > 0 && <DropdownMenuSeparator />}
						{details && (
							<DropdownMenuItem onSelect={() => setExpanded((open) => !open)}>
								{expanded ? (
									<Trans>Hide details</Trans>
								) : (
									<Trans>Show details</Trans>
								)}
							</DropdownMenuItem>
						)}
						<CopyErrorItem
							text={[title, error?.message, error?.detail]
								.filter(Boolean)
								.join("\n\n")}
						/>
						{actions && (
							<DropdownMenuItem
								onSelect={() => actions.setDismissed(turnId, true)}
							>
								<Trans>Dismiss error</Trans>
							</DropdownMenuItem>
						)}
					</ActionCardMenu>
					{main ? (
						<Button
							aria-expanded={main.expanded}
							disabled={main.disabled || (!!sessionFailure && running !== null)}
							onClick={main.onClick}
							size="sm"
						>
							{main.label}
						</Button>
					) : (
						accountSwitch && (
							<UsageAccountMenu
								{...accountSwitch}
								trigger={
									<Button size="sm">
										<Trans>Switch account</Trans>
									</Button>
								}
							/>
						)
					)}
				</>
			}
		>
			{signingIn && recovery && !manualSignIn && (
				<SignInCommand command={error?.loginCommand} />
			)}
			{newChatFailed && (
				<p className="text-destructive">
					<Trans>Couldn't start a new chat.</Trans>
				</p>
			)}
			{expanded && details && <ActionCardDetails text={details} />}
			{agentSignIn && restart && (
				<AgentSignInDialog
					onOpenChange={setSignInOpen}
					open={signInOpen}
					restartAndContinue={restart}
					signIn={agentSignIn}
				/>
			)}
		</ActionCard>
	);
}
