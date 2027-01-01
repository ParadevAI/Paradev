import type { I18n } from "@lingui/core";
import { useLingui } from "@lingui/react/macro";
import { isSpeedOption, SPEED_FAST, SPEED_OFF } from "@superset/chat/core";
import type {
	AvailableCommand,
	SessionConfigOption,
	SessionGoal,
} from "@superset/chat/protocol";
import type {
	ComposerActionContext,
	PromptInputCommand,
	PromptInputHandle,
} from "@superset/chat-ui/PromptInput";
import { COMPANY } from "@superset/shared/constants";
import { toast } from "@superset/ui/sonner";
import { type RefObject, useCallback, useMemo, useState } from "react";
import { useCreateAutomation } from "renderer/routes/_authenticated/_dashboard/hooks/useCreateAutomation";
import type { ChatForkTarget } from "../../../../types";
import { commandChip } from "../../../../utils/commandChip";
import {
	APP_COMMANDS,
	type AppCommand,
	type AppCommandContext,
	type GoalControl,
} from "../../utils/appCommands";
import { splitInvocation } from "../../utils/commandArgs";
import { resolveCollisions } from "../../utils/commandCollisions";
import { PLAN_ID, type PlanSwitch, planControl } from "../../utils/planControl";
import { restoreCommand } from "../../utils/restoreCommand";

const CLAUDE_PRESET_ID = "claude";

export type TypedCommandOutcome = "not-app" | "ran" | "kept";

function hintText(command: AppCommand, i18n: I18n): string | undefined {
	if (typeof command.hint === "string") return command.hint;
	return command.hint && i18n._(command.hint);
}

export type UseAppCommandsOptions = {
	inputRef: RefObject<PromptInputHandle | null>;
	availableCommands: AvailableCommand[];
	presetId?: string;
	/** The project an automation made here belongs to. */
	projectId?: string | null;
	/** The configured agent an automation made here runs; the preset when absent. */
	automationAgent?: string;
	/** Where an automation made here runs; this device when absent. */
	automationHost?: { id: string; environmentId?: string };
	/** False where an automation would not run on the host shown. */
	canCreateAutomation?: boolean;
	configOptions?: SessionConfigOption[];
	onSetConfigOption?: (configId: string, value: string) => unknown;
	modes?: { id: string }[];
	currentModeId?: string;
	onSetMode?: (modeId: string) => void;
	openModelPicker?: () => void;
	onNewChat?: () => void;
	onFork?: (target: ChatForkTarget) => void;
	canForkToWorktree?: boolean;
	/** In a side chat, which is a copy of its main chat and never starts over. */
	inSideChat?: boolean;
	/** Resolves false when the side chat did not open. */
	onOpenSideChat?: (question: string) => Promise<boolean>;
	onOpenHistory?: () => void;
	onOpenFind?: () => void;
	openStatus?: () => void;
	openMcp?: (composer: ComposerActionContext) => void;
	goal?: SessionGoal;
	onControlGoal?: (control: GoalControl) => void;
	/** Writing to a subagent: only commands about the message itself apply. */
	toSubagent: boolean;
};

export function useAppCommands({
	inputRef,
	availableCommands,
	presetId,
	projectId,
	automationAgent,
	automationHost,
	canCreateAutomation = true,
	configOptions,
	onSetConfigOption,
	modes,
	currentModeId,
	onSetMode,
	openModelPicker,
	onNewChat,
	onFork,
	canForkToWorktree,
	inSideChat = false,
	onOpenSideChat,
	onOpenHistory,
	onOpenFind,
	openStatus,
	openMcp,
	goal,
	onControlGoal,
	toSubagent,
}: UseAppCommandsOptions): {
	commands: PromptInputCommand[];
	hiddenAgentNames: ReadonlySet<string>;
	runTyped: (text: string, withAttachments: boolean) => TypedCommandOutcome;
} {
	const { t, i18n } = useLingui();
	const { create: createAutomation } = useCreateAutomation();

	const [modeBeforePlan, setModeBeforePlan] = useState(currentModeId);
	if (
		currentModeId &&
		currentModeId !== PLAN_ID &&
		currentModeId !== modeBeforePlan
	) {
		setModeBeforePlan(currentModeId);
	}

	const context = useMemo<AppCommandContext>(() => {
		const leaveComposer = (action: () => void) => () =>
			queueMicrotask(() => {
				inputRef.current?.blur();
				action();
			});
		const mcp = openMcp
			? {
					openMcp: (composer: ComposerActionContext) =>
						queueMicrotask(() => openMcp(composer)),
				}
			: {};
		if (toSubagent) return mcp;
		const speed = configOptions?.find(isSpeedOption);
		const fastTier =
			speed?.options.find((entry) => entry.id === SPEED_FAST) ??
			speed?.options.find((entry) => entry.id !== SPEED_OFF);
		const plan = planControl({
			configOptions: configOptions ?? [],
			modes: modes ?? [],
			currentModeId,
			modeBeforePlan,
		});
		const apply = (change: PlanSwitch) => {
			if ("modeId" in change) onSetMode?.(change.modeId);
			else onSetConfigOption?.(change.configId, change.value);
		};
		const goalControls = (["pause", "clear"] as const).filter((control) =>
			goal?.actions.includes(control),
		);
		return {
			...mcp,
			...(onControlGoal &&
			availableCommands.some((command) => command.name === "goal")
				? {
						goal: Object.fromEntries(
							goalControls.map((control) => [
								control,
								() => onControlGoal(control),
							]),
						),
					}
				: {}),
			...(inSideChat
				? {
						newChat: {
							explainUnavailable: () =>
								toast.info(
									t({ message: "Start a new chat from the main chat" }),
								),
						},
					}
				: onNewChat
					? { newChat: onNewChat }
					: {}),
			...(openModelPicker
				? { openModelPicker: leaveComposer(openModelPicker) }
				: {}),
			...(speed && fastTier && onSetConfigOption
				? {
						fast: {
							on: (speed.currentValue ?? SPEED_OFF) !== SPEED_OFF,
							set: (on: boolean) =>
								onSetConfigOption(speed.id, on ? fastTier.id : SPEED_OFF),
						},
					}
				: !speed &&
						presetId === CLAUDE_PRESET_ID &&
						availableCommands.some((command) => command.name === "fast")
					? {
							fast: {
								explainUnavailable: () =>
									toast.error(
										t({
											message:
												"Fast mode is not available for this model. Choose a model that supports it.",
										}),
									),
							},
						}
					: {}),
			...(plan && ("modeId" in plan.enter ? onSetMode : onSetConfigOption)
				? {
						plan: {
							active: plan.active,
							enter: () => apply(plan.enter),
							leave: () => apply(plan.leave),
						},
					}
				: inSideChat
					? {
							plan: {
								explainUnavailable: () =>
									toast.info(
										t({
											message:
												"A side chat stays ask-only. Use the main chat to make changes.",
										}),
									),
							},
						}
					: {}),
			...(onFork
				? {
						fork: {
							targets: canForkToWorktree
								? (["workspace", "worktree"] as const)
								: (["workspace"] as const),
							run: onFork,
						},
					}
				: {}),
			...(onOpenSideChat
				? {
						openSideChat: (question: string, commandName: string) => {
							void onOpenSideChat(question).then((opened) => {
								if (opened || !question) return;
								restoreCommand(
									inputRef,
									`/${commandName} ${question}`,
									(restore) =>
										toast(
											t({
												message: `Add the /${commandName} question back to your message?`,
											}),
											{
												action: {
													label: t({ message: "Add back" }),
													onClick: restore,
												},
												duration: 15_000,
											},
										),
								);
							});
						},
					}
				: {}),
			...(onOpenHistory ? { openHistory: leaveComposer(onOpenHistory) } : {}),
			...(onOpenFind ? { openFind: leaveComposer(onOpenFind) } : {}),
			...(openStatus ? { openStatus: leaveComposer(openStatus) } : {}),
			...(canCreateAutomation
				? {
						createAutomation: (prompt: string) => {
							void createAutomation({
								prompt,
								...((automationAgent ?? presetId)
									? { agent: automationAgent ?? presetId }
									: {}),
								projectId,
								...(automationHost ? { host: automationHost } : {}),
							}).then((created) => {
								if (created) return;
								restoreCommand(
									inputRef,
									`/automation ${prompt}`.trim(),
									(restore) =>
										toast(
											t({
												message:
													"Add the /automation prompt back to your message?",
											}),
											{
												action: {
													label: t({ message: "Add back" }),
													onClick: restore,
												},
												duration: 15_000,
											},
										),
								);
							});
						},
					}
				: {}),
		};
	}, [
		automationAgent,
		automationHost,
		availableCommands,
		canCreateAutomation,
		canForkToWorktree,
		configOptions,
		createAutomation,
		currentModeId,
		goal,
		inSideChat,
		inputRef,
		modeBeforePlan,
		modes,
		onControlGoal,
		onFork,
		onNewChat,
		onOpenFind,
		onOpenHistory,
		onOpenSideChat,
		onSetConfigOption,
		onSetMode,
		openMcp,
		openModelPicker,
		openStatus,
		presetId,
		projectId,
		t,
		toSubagent,
	]);

	const resolved = useMemo(
		() =>
			resolveCollisions(
				APP_COMMANDS.filter((command) => command.available(context)),
				availableCommands.map((command) => command.name),
			),
		[availableCommands, context],
	);

	const run = useCallback(
		(
			command: AppCommand,
			args: string,
			composer: ComposerActionContext,
			typedName?: string,
		): boolean => {
			if (command.run(context, args, composer, typedName) === "done")
				return true;
			const name = command.name;
			const hint = hintText(command, i18n);
			toast.error(
				hint
					? t({ message: `Usage: /${name} ${hint}` })
					: t({ message: `/${name} doesn't take arguments` }),
			);
			return false;
		},
		[context, i18n, t],
	);

	const commands = useMemo<PromptInputCommand[]>(
		() =>
			resolved.app.flatMap(({ command, aliases }) => {
				if (command.listed && !command.listed(context)) return [];
				const Icon = command.icon;
				const row = {
					title: `/${command.name}`,
					icon: <Icon className="size-3.5" />,
					group: COMPANY.NAME,
					searchAliases: aliases,
				};
				const choices = command.choices?.(context) ?? [];
				if (choices.length > 0) {
					return choices.map((choice) => ({
						...row,
						id: `app:${command.name}:${choice.arg}`,
						hint: choice.arg,
						description: i18n._(choice.description),
						completion: commandChip(`${command.name} ${choice.arg}`),
						onSelect: (composer: ComposerActionContext) => {
							run(command, choice.arg, composer);
						},
					}));
				}
				const description = i18n._(command.description);
				const hint = hintText(command, i18n);
				const completion = commandChip(command.name, description);
				return [
					{
						...row,
						id: `app:${command.name}`,
						...(hint ? { hint } : {}),
						description,
						completion,
						onSelect: (composer: ComposerActionContext) => {
							if (command.takesText) composer.insertChip(completion);
							else run(command, "", composer);
						},
					},
				];
			}),
		[context, i18n, resolved, run],
	);

	const runTyped = useCallback(
		(text: string, withAttachments: boolean): TypedCommandOutcome => {
			const invocation = splitInvocation(text);
			const input = inputRef.current;
			if (!invocation || !input) return "not-app";
			const entry = resolved.app.find(
				({ command, aliases }) =>
					command.name === invocation.name || aliases.includes(invocation.name),
			);
			if (!entry || entry.command.sentToAgent?.(context, invocation.args))
				return "not-app";
			if (withAttachments) {
				const name = entry.command.name;
				toast.error(t({ message: `/${name} doesn't take attachments` }));
				return "kept";
			}
			const composer: ComposerActionContext = {
				insertChip: input.insertChip,
				attachFiles: input.openFileDialog,
				openPanel: input.openPanel,
				query: "",
			};
			return run(entry.command, invocation.args, composer, invocation.name)
				? "ran"
				: "kept";
		},
		[context, inputRef, resolved, run, t],
	);

	return {
		commands,
		hiddenAgentNames: resolved.hiddenAgentNames,
		runTyped,
	};
}
