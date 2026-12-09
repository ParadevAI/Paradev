import { Trans, useLingui } from "@lingui/react/macro";
import { withQuotedReplies } from "@superset/chat/core";
import type {
	AvailableCommand,
	SessionConfigOption,
	SessionUsage,
	UserContent,
} from "@superset/chat/protocol";
import type {
	ComposerActionContext,
	ComposerChip,
	ComposerDraft,
	ComposerMentionEntry,
	ComposerMentionProvider,
	PromptInputCommand,
	PromptInputHandle,
	PromptInputSubmitPayload,
} from "@superset/chat-ui/PromptInput";
import { formatRelativeTime } from "@superset/i18n/format";
import { usePaneFocus } from "@superset/panes";
import { foldLegacyPluginCommands } from "@superset/shared/slash-commands";
import { toast } from "@superset/ui/sonner";
import { cn } from "@superset/ui/utils";
import { useWorkspaceClient, workspaceTrpc } from "@superset/workspace-client";
import {
	memo,
	type Ref,
	useCallback,
	useEffect,
	useId,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useIsDarkTheme } from "renderer/assets/app-icons/preset-icons";
import { PluginIcon } from "renderer/components/PluginIcon";
import { env } from "renderer/env.renderer";
import { useChatSendMode } from "renderer/hooks/useChatSendMode";
import { formatHotkeyDisplay, PLATFORM, useHotkey } from "renderer/hotkeys";
import { FileIcon } from "renderer/lib/fileIcons";
import { AgentComposer } from "renderer/routes/_authenticated/components/AgentComposer";
import {
	type AgentSwitcher,
	ModelPicker,
} from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker";
import {
	ModePicker,
	type SessionMode,
} from "renderer/routes/_authenticated/components/AgentComposer/components/ModePicker";
import { useFooterTier } from "renderer/routes/_authenticated/components/AgentComposer/hooks/useFooterTier";
import { useGitHubMentionProviders } from "renderer/routes/_authenticated/components/AgentComposer/hooks/useGitHubMentionProviders";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useChatComposerStore } from "../../../../stores/chatComposerStore";
import { CHAT_COLUMN_CLASSNAME, CHAT_GUTTER_CLASSNAME } from "../../constants";
import { useChatWiring } from "../../hooks/useSessionClient";
import { useChatPaneActions } from "../../providers/ChatPaneActionsProvider";
import type { ChatForkTarget } from "../../types";
import { chatContextLine, chatReferenceChip } from "../../utils/chatReference";
import {
	commandChip,
	isSigilSkill,
	LEADING_COMMAND,
} from "../../utils/commandChip";
import { fileMentionChip, fileMentionMatches } from "../../utils/fileMentions";
import { mcpContextLine } from "../../utils/mcpServerChips";
import { elementsForChips } from "../../utils/messageElements";
import {
	type NextPromptTurn,
	useNextPromptSuggestion,
} from "../SessionView/hooks/useNextPromptSuggestion/useNextPromptSuggestion";
import { AccountLimitNotice } from "./components/AccountLimitNotice";
import { ContextWindowRing } from "./components/ContextWindowRing";
import { PdevUsage } from "./components/PdevUsage";
import { FILE_SEARCH_LIMIT } from "./constants";
import { useAppCommands } from "./hooks/useAppCommands";
import {
	isEmptyDraft,
	prependToDraft,
	takeRecoveredDraft,
	useComposerDraft,
} from "./hooks/useComposerDraft";
import { useDrawerEntry } from "./hooks/useDrawerEntry";
import { useLinkChips } from "./hooks/useLinkChips";
import { useMcpServerPicker } from "./hooks/useMcpServerPicker";
import { useStatusDialog } from "./hooks/useStatusDialog";
import { useUploadAttachments } from "./hooks/useUploadAttachments";
import { isUnclaimedEscape } from "./utils/isUnclaimedEscape";

export type SubagentBlock = "agent" | "ended" | "stopped" | "failed" | "host";

export type ComposerTarget = {
	name: string;
	disabledReason?: string;
	blockedBy?: SubagentBlock;
	onStop?: () => void;
};

export type ComposerHandle = Pick<
	PromptInputHandle,
	"restoreDraft" | "addFiles" | "addQuote" | "focus"
> & {
	insertPrompt: (prompt: string) => void;
	returnFocus: (recallHistory?: boolean) => void;
	openModelPicker: () => void;
};

export type ComposerProps = {
	workspaceId: string;
	/** This chat's own session, left out of the chats it can mention. */
	sessionId?: string;
	nextPromptTurn?: NextPromptTurn | null;
	nextPromptHost?: string | null;
	nextPromptProvider?: string;
	nextPromptReady?: boolean;
	nextPromptBlocked?: boolean;
	presetId?: string;
	draftKey: string;
	draftPersisted?: boolean;
	inputRef?: Ref<ComposerHandle>;
	availableCommands: AvailableCommand[];
	configOptions?: SessionConfigOption[];
	onSetConfigOption?: (configId: string, value: string) => unknown;
	onModelPickerOpenChange?: (open: boolean) => void;
	agentSwitcher?: AgentSwitcher;
	modes?: SessionMode[];
	currentModeId?: string;
	onSetMode?: (modeId: string) => void;
	onSend: (
		content: UserContent[],
		options: { steer: boolean; draft: ComposerDraft },
	) => unknown;
	/** Opens the pane header's chat history picker, as `/resume` does. */
	onOpenHistory?: () => void;
	onNewChat?: () => void;
	onFork?: (target: ChatForkTarget) => void;
	canForkToWorktree?: boolean;
	onOpenFind?: () => void;
	history?: string[];
	isActive?: boolean;
	placeholder?: string;
	disabled?: boolean;
	onCancelTurn?: (() => void) | null;
	target?: ComposerTarget;
	/** Takes text left in the composer when it becomes read-only. */
	onDraftBlocked?: (draft: ComposerDraft) => void;
	escapeGoesBack?: boolean;
	onEnterDrawer?: (options: { actionableOnly: boolean }) => boolean;
	/** Steers the first queued prompt into the running turn. */
	onSteerQueued?: () => void;
	sessionUsage?: SessionUsage | null;
	turnRunning?: boolean;
	/** A prompt is on its way: Stop shows, disabled until there is a turn to stop. */
	promptPending?: boolean;
	awaitingBackground?: boolean;
	terminalId?: string;
	agentLabel?: string;
	/** A usage limit holds the chat; its notice sits above the composer. */
	usageLimited?: boolean;
};

const HIDDEN_AGENT_COMMANDS = new Set(["rewind"]);

/**
 * The agent's own slash commands, in the shape the composer's menu takes.
 * Selecting one inserts a chip that serializes back to `/name`, or `$name` for
 * an agent whose skills carry that sigil, so the agent receives what it
 * advertised. Such an agent's other commands only run at the message start.
 */
function toMenuCommands(
	commands: AvailableCommand[],
	groups: { commands: string; mcp: string },
): PromptInputCommand[] {
	const sigilSkills = commands.some((command) => isSigilSkill(command.name));
	return foldLegacyPluginCommands(commands).map(
		({ command, legacyAliases }) => ({
			id: command.name,
			title: isSigilSkill(command.name) ? command.name : `/${command.name}`,
			...(legacyAliases.length > 0 ? { searchAliases: legacyAliases } : {}),
			...(command.hint ? { hint: command.hint } : {}),
			description: command.description ?? "",
			group: command.category === "mcp" ? groups.mcp : groups.commands,
			inline: !sigilSkills || isSigilSkill(command.name),
			onSelect: (ctx) => {
				ctx.insertChip(commandChip(command.name, command.description));
			},
		}),
	);
}

const FOCUS_HANDOFF_MS = 1000;

const SEND_NOW_KEYS = formatHotkeyDisplay(
	PLATFORM === "mac" ? "meta+enter" : "ctrl+enter",
	PLATFORM,
).text;
let focusHandoff: { draftKey: string; at: number } | null = null;

export const Composer = memo(function Composer({
	presetId,
	agentLabel,
	agentSwitcher,
	availableCommands,
	canForkToWorktree,
	configOptions,
	escapeGoesBack = false,
	currentModeId,
	modes,
	onSetConfigOption,
	onModelPickerOpenChange,
	onSetMode,
	disabled,
	draftKey,
	draftPersisted = true,
	inputRef,
	history,
	isActive,
	onCancelTurn,
	onEnterDrawer,
	onSteerQueued,
	onFork,
	onNewChat,
	onOpenFind,
	onSend,
	onOpenHistory,
	placeholder,
	sessionUsage,
	target,
	onDraftBlocked,
	turnRunning = false,
	promptPending = false,
	awaitingBackground = false,
	terminalId,
	usageLimited = false,
	workspaceId,
	sessionId,
	nextPromptTurn,
	nextPromptHost,
	nextPromptProvider,
	nextPromptReady = false,
	nextPromptBlocked = false,
}: ComposerProps) {
	const { t } = useLingui();
	const blocked = disabled || target?.disabledReason !== undefined;
	const readOnly = target?.blockedBy !== undefined;
	const stop = readOnly
		? undefined
		: target
			? target.onStop
			: (onCancelTurn ?? undefined);
	const name = target?.name ?? "";
	const trpcUtils = workspaceTrpc.useUtils();
	const { hostUrl } = useWorkspaceClient();
	const { data: workspace } = workspaceTrpc.workspace.get.useQuery({
		id: workspaceId,
	});
	const githubProviders = useGitHubMentionProviders(
		useMemo(
			() =>
				workspace?.projectId && hostUrl
					? { projectId: workspace.projectId, hostUrl }
					: null,
			[workspace?.projectId, hostUrl],
		),
	);
	const {
		send: uploadAttachments,
		trackAttached,
		uploading,
	} = useUploadAttachments(workspaceId);
	const { storedDraft, onDraftChange, clearDraft, takeDraft } =
		useComposerDraft(draftKey, draftPersisted);
	const [draftStatus, setDraftStatus] = useState<{
		key: string;
		empty: boolean;
	}>();
	const draftEmpty =
		draftStatus?.key === draftKey
			? draftStatus.empty
			: storedDraft === undefined || isEmptyDraft(storedDraft);
	const chatModelId = configOptions?.find(
		(option) => option.category === "model",
	)?.currentValue;
	const nextPrompt = useNextPromptSuggestion({
		sessionId,
		hostUrl: nextPromptHost,
		chatProvider: nextPromptProvider,
		chatModelId,
		ready: nextPromptReady,
		eligible:
			draftEmpty &&
			isActive !== false &&
			!nextPromptBlocked &&
			!blocked &&
			!readOnly &&
			!turnRunning &&
			!promptPending,
		turn: nextPromptTurn,
	});
	const dismissNextPrompt = nextPrompt.dismiss;
	const changeDraft = useCallback(
		(draft: ComposerDraft) => {
			const empty = isEmptyDraft(draft);
			if (!empty) dismissNextPrompt();
			setDraftStatus((previous) =>
				previous?.key === draftKey && previous.empty === empty
					? previous
					: { key: draftKey, empty },
			);
			onDraftChange(draft);
			trackAttached(draft.attachments.map((attachment) => attachment.file));
		},
		[dismissNextPrompt, draftKey, onDraftChange, trackAttached],
	);
	const [editorResets, setEditorResets] = useState(0);
	const blockedDraftSink = useRef(onDraftBlocked);
	useLayoutEffect(() => {
		blockedDraftSink.current = readOnly ? onDraftBlocked : undefined;
	}, [readOnly, onDraftBlocked]);
	useLayoutEffect(() => {
		if (!readOnly || !onDraftBlocked) return;
		const draft = takeDraft();
		if (!draft) return;
		onDraftBlocked(draft);
		setEditorResets((count) => count + 1);
	}, [readOnly, takeDraft, onDraftBlocked]);
	const promptInputRef = useRef<PromptInputHandle>(null);
	const steerByDefault = useChatSendMode() === "steer";
	const focusInput = useCallback(() => {
		if (!readOnly) promptInputRef.current?.focus();
	}, [readOnly]);
	const recallHistory = useCallback(
		() => promptInputRef.current?.recallPreviousPrompt(),
		[],
	);
	const drawerEntry = useDrawerEntry({
		enterDrawer: onEnterDrawer,
		focusComposer: focusInput,
		recallHistory,
	});
	const { returnFocus } = drawerEntry;
	const mcpPicker = useMcpServerPicker({
		workspaceId,
		presetId,
		sessionId,
	});
	const [modelPickerOpen, setModelPickerOpen] = useState(false);
	const changeModelPickerOpen = useCallback(
		(open: boolean) => {
			setModelPickerOpen(open);
			onModelPickerOpenChange?.(open);
		},
		[onModelPickerOpenChange],
	);
	useImperativeHandle(
		inputRef,
		() => ({
			restoreDraft: (draft: ComposerDraft) =>
				promptInputRef.current?.restoreDraft(draft),
			addFiles: (files: File[]) => promptInputRef.current?.addFiles(files),
			addQuote: (text: string) => promptInputRef.current?.addQuote(text),
			insertPrompt: (prompt: string) => {
				const input = promptInputRef.current;
				if (!input) return;
				input.restoreDraft({
					segments: [
						{
							type: "text",
							text: input.isEmpty() ? prompt : `\n\n${prompt}`,
						},
					],
					attachments: [],
				});
			},
			focus: focusInput,
			returnFocus,
			openModelPicker: () => changeModelPickerOpen(true),
		}),
		[focusInput, returnFocus, changeModelPickerOpen],
	);
	const rootRef = useRef<HTMLDivElement>(null);
	const footerTier = useFooterTier(rootRef);
	const composerId = useId();
	useEffect(() => {
		const { register, unregister } = useChatComposerStore.getState();
		register(composerId, workspaceId, {
			addFiles: (files) => promptInputRef.current?.addFiles(files),
		});
		return () => unregister(composerId);
	}, [composerId, workspaceId]);
	useEffect(() => {
		const recovered = takeRecoveredDraft(draftKey);
		if (recovered) promptInputRef.current?.restoreDraft(recovered);
	}, [draftKey]);
	useLayoutEffect(() => {
		const handoff = focusHandoff;
		if (handoff?.draftKey === draftKey) {
			focusHandoff = null;
			const focusIsFree =
				!document.activeElement || document.activeElement === document.body;
			if (focusIsFree && Date.now() - handoff.at < FOCUS_HANDOFF_MS) {
				promptInputRef.current?.focus();
			}
		}
		const root = rootRef.current;
		return () => {
			if (root?.contains(document.activeElement)) {
				focusHandoff = { draftKey, at: Date.now() };
			}
		};
	}, [draftKey]);
	usePaneFocus(focusInput);
	useHotkey("FOCUS_CHAT_INPUT", () => promptInputRef.current?.focus(), {
		enabled: Boolean(isActive) && !readOnly,
	});
	useHotkey(
		"CHAT_ADD_ATTACHMENT",
		() => promptInputRef.current?.openFileDialog(),
		{ enabled: Boolean(isActive) && !readOnly },
	);
	useEffect(() => {
		if (!isActive || readOnly) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (isUnclaimedEscape(event)) {
				event.preventDefault();
				promptInputRef.current?.focus();
				return;
			}
			if (event.key !== "/" || event.defaultPrevented) return;
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			if (event.isComposing || event.getModifierState("AltGraph")) return;
			const target = event.target;
			if (
				target instanceof HTMLElement &&
				(target.isContentEditable ||
					target.closest("input, textarea, select, [contenteditable]"))
			)
				return;
			event.preventDefault();
			promptInputRef.current?.focus();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isActive, readOnly]);
	const collections = useCollections();
	const { getOpenFilePaths } = useChatPaneActions();
	const searchFiles = useCallback(
		async (query: string) => {
			const { matches } = query.trim()
				? await trpcUtils.filesystem.searchFiles
						.fetch({
							workspaceId,
							query,
							includeHidden: false,
							limit: FILE_SEARCH_LIMIT,
						})
						.catch(() => ({ matches: [] }))
				: { matches: [] };
			// Read at call time: a subscription re-renders on every pane change
			// and restarts the open menu's search.
			return fileMentionMatches(
				query,
				collections.workspaceLocalState.get(workspaceId)?.recentlyViewedFiles ??
					[],
				getOpenFilePaths?.() ?? new Set(),
				matches,
			).map(
				(file): ComposerMentionEntry => ({
					id: file.absolutePath,
					label: file.name,
					description: file.relativePath,
					icon: <FileIcon className="size-4" fileName={file.name} />,
					select: (ctx) => ctx.insertChip(fileMentionChip(file.relativePath)),
				}),
			);
		},
		[trpcUtils, workspaceId, collections, getOpenFilePaths],
	);

	const { transport } = useChatWiring();
	const { workspaces: hostWorkspaces } = useHostWorkspaces();
	const otherHostOf = useCallback(
		(chatWorkspaceId: string) => {
			const hostOf = (id: string) =>
				hostWorkspaces.find((workspace) => workspace.id === id)?.hostId;
			const chatHost = hostOf(chatWorkspaceId);
			return chatHost && chatHost !== hostOf(workspaceId) ? chatHost : null;
		},
		[hostWorkspaces, workspaceId],
	);
	const isDark = useIsDarkTheme();
	const searchChats = useCallback(
		async (query: string) => {
			const needle = query.trim().toLowerCase();
			// A host older than `query` ignores it; the filter below still applies.
			const sessions = await transport.listSessions({
				workspaceId,
				limit: 50,
				...(needle ? { query: needle } : {}),
			});
			return sessions
				.filter((session) => session.sessionId !== sessionId)
				.map((session) => ({
					session,
					title: session.title?.trim() || t({ message: "Untitled chat" }),
				}))
				.filter(({ title }) => !needle || title.toLowerCase().includes(needle))
				.sort((a, b) => b.session.updatedAt - a.session.updatedAt)
				.map(
					({ session, title }): ComposerMentionEntry => ({
						id: session.sessionId,
						label: title,
						description: formatRelativeTime(new Date(session.updatedAt)),
						icon: <PluginIcon className="size-4" pluginName="superset" />,
						select: (ctx) =>
							ctx.insertChip(
								chatReferenceChip(
									{ workspaceId, sessionId: session.sessionId, title },
									{ webUrl: env.NEXT_PUBLIC_WEB_URL, isDark },
								),
							),
					}),
				);
		},
		[transport, workspaceId, sessionId, isDark, t],
	);

	const mentionProviders = useMemo<ComposerMentionProvider[]>(
		() => [
			{
				id: "files",
				title: t({ message: "Files" }),
				priority: 1,
				source: {
					kind: "search",
					search: searchFiles,
					emptyState: t({ message: "Type to search files..." }),
				},
			},
			{
				id: "chats",
				title: t({ message: "Chats" }),
				priority: 3,
				source: {
					kind: "search",
					search: searchChats,
					emptyState: t({ message: "No other chats here" }),
				},
			},
			...githubProviders,
		],
		[githubProviders, searchFiles, searchChats, t],
	);

	const linkChips = useLinkChips();
	const statusDetails = useMemo(
		() =>
			terminalId
				? {
						workspaceId,
						terminalId,
						agentLabel,
						configOptions: configOptions ?? [],
						modes,
						currentModeId,
						usage: sessionUsage ?? null,
					}
				: undefined,
		[
			workspaceId,
			terminalId,
			agentLabel,
			configOptions,
			modes,
			currentModeId,
			sessionUsage,
		],
	);
	const status = useStatusDialog(statusDetails);
	const canCompact = availableCommands.some(
		(command) => command.name === "compact",
	);
	const compact = useCallback(
		() =>
			onSend([{ type: "text", text: "/compact" }], {
				steer: false,
				draft: {
					segments: [{ type: "text", text: "/compact" }],
					attachments: [],
				},
			}),
		[onSend],
	);
	const hasModelPicker =
		!target &&
		onSetConfigOption !== undefined &&
		(configOptions?.some(
			(option) => option.category === "model" && option.options.length > 0,
		) === true ||
			(agentSwitcher?.agents.length ?? 0) > 1);
	const openModelPicker = useCallback(
		() => changeModelPickerOpen(true),
		[changeModelPickerOpen],
	);
	const openMcp = useCallback(
		(ctx: ComposerActionContext) => mcpPicker.open.current(ctx),
		[mcpPicker.open],
	);
	const appCommands = useAppCommands({
		inputRef: promptInputRef,
		availableCommands,
		...(presetId ? { presetId } : {}),
		...(configOptions ? { configOptions } : {}),
		...(onSetConfigOption ? { onSetConfigOption } : {}),
		...(modes ? { modes } : {}),
		...(currentModeId ? { currentModeId } : {}),
		...(onSetMode ? { onSetMode } : {}),
		...(hasModelPicker ? { openModelPicker } : {}),
		...(onNewChat ? { onNewChat } : {}),
		...(onFork ? { onFork } : {}),
		...(canForkToWorktree ? { canForkToWorktree } : {}),
		...(onOpenHistory ? { onOpenHistory } : {}),
		...(onOpenFind ? { onOpenFind } : {}),
		...(status.available ? { openStatus: status.open } : {}),
		...(mcpPicker.available ? { openMcp } : {}),
		toSubagent: target !== undefined,
	});
	const { hiddenAgentNames, runTyped } = appCommands;
	const commands = useMemo(
		() => [
			...appCommands.commands,
			...toMenuCommands(
				availableCommands.filter(
					(command) =>
						!hiddenAgentNames.has(command.name) &&
						!HIDDEN_AGENT_COMMANDS.has(command.name),
				),
				{
					commands: t({ message: "Commands" }),
					mcp: t({ message: "MCP Server Commands" }),
				},
			),
		],
		[appCommands.commands, availableCommands, hiddenAgentNames, t],
	);

	const send = useCallback(
		async (
			text: string,
			files: File[],
			mentions: ComposerChip[],
			quotes: string[],
			steer: boolean,
			draft: ComposerDraft,
		) => {
			const upload = await uploadAttachments(files);
			if (!upload.ok) {
				const keep = new Set(upload.keep);
				const restored: ComposerDraft = {
					...draft,
					attachments: draft.attachments.filter((attachment) =>
						keep.has(attachment.file),
					),
				};
				const input = promptInputRef.current;
				const sink = blockedDraftSink.current;
				if (sink) sink(restored);
				else if (input) input.restoreDraft(restored);
				else prependToDraft(draftKey, [restored]);
				return;
			}
			const { tags, parts } = upload;
			const message = text.trim();
			const quoted = withQuotedReplies(quotes, message);
			const elements = elementsForChips(
				message,
				mentions,
				quoted.slice(0, quoted.length - message.length),
			);
			const mcpContext = mcpContextLine(
				mentions.flatMap((chip) => mcpPicker.serverNameOf(chip) ?? []),
			);
			const chatContext = chatContextLine(
				mentions,
				env.NEXT_PUBLIC_WEB_URL,
				otherHostOf,
			);
			const body = [quoted, ...tags].filter(Boolean).join("\n");
			onSend(
				[
					...(body || parts.length === 0
						? [
								{
									type: "text" as const,
									text: body,
									...(elements.length > 0 ? { elements } : {}),
								},
							]
						: []),
					...[mcpContext, chatContext].flatMap((context) =>
						context
							? [{ type: "text" as const, text: context, hidden: true }]
							: [],
					),
					...parts,
				],
				{ steer, draft },
			);
			clearDraft();
			dismissNextPrompt();
			setDraftStatus({ key: draftKey, empty: true });
		},
		[
			onSend,
			uploadAttachments,
			clearDraft,
			dismissNextPrompt,
			draftKey,
			mcpPicker.serverNameOf,
			otherHostOf,
		],
	);

	const handleSubmit = useCallback(
		({
			text,
			files,
			mentions,
			quotes,
			steer,
			draft,
		}: PromptInputSubmitPayload) => {
			if (
				blocked ||
				(text.trim() === "" && files.length === 0 && quotes.length === 0)
			)
				return false;
			const typed = runTyped(text, files.length > 0 || quotes.length > 0);
			if (typed === "ran") return;
			if (typed === "kept") return false;
			const name = LEADING_COMMAND.exec(text.trim())?.[1];
			if (
				name &&
				!target &&
				availableCommands.length > 0 &&
				!availableCommands.some((command) => command.name === name)
			) {
				toast.error(t({ message: `Unknown command /${name}` }));
				return false;
			}
			// The agent runs a command only when the prompt starts with it.
			if (
				name &&
				quotes.length > 0 &&
				availableCommands.some((command) => command.name === name)
			) {
				toast.error(t({ message: `/${name} doesn't take quotes` }));
				return false;
			}
			return send(text, files, mentions, quotes, steer, draft);
		},
		[availableCommands, blocked, runTyped, send, t, target],
	);

	return (
		<div
			ref={rootRef}
			className={cn(CHAT_GUTTER_CLASSNAME, "pt-1 pb-5")}
			onKeyDownCapture={drawerEntry.onKeyDownCapture}
			onFocusCapture={() =>
				useChatComposerStore.getState().markActive(composerId)
			}
		>
			{!usageLimited && terminalId && (
				<AccountLimitNotice
					className={CHAT_COLUMN_CLASSNAME}
					terminalId={terminalId}
					workspaceId={workspaceId}
				/>
			)}
			<div className={cn(readOnly && "opacity-50")} inert={readOnly}>
				<AgentComposer
					className={cn(CHAT_COLUMN_CLASSNAME, "relative z-20")}
					commands={commands}
					draft={storedDraft}
					chipForPaste={linkChips.chipForPaste}
					renderChip={linkChips.renderChip}
					history={history}
					key={`${draftKey}#${editorResets}`}
					mentionProviders={mentionProviders}
					onDraftChange={changeDraft}
					suggestion={nextPrompt.text}
					onSuggestionAccept={dismissNextPrompt}
					onSuggestionDismiss={dismissNextPrompt}
					onStop={stop}
					onSubmit={handleSubmit}
					ref={promptInputRef}
					placeholder={
						target
							? (target.disabledReason ?? t({ message: `Message ${name}…` }))
							: awaitingBackground && !steerByDefault
								? t({
										message: `Queue a message · ${SEND_NOW_KEYS} to send now`,
									})
								: (placeholder ??
									t({
										message: "Ask the agent, @mention files, run /commands",
									}))
					}
					status={
						stop || promptPending
							? "streaming"
							: awaitingBackground && !target
								? "background"
								: "ready"
					}
					stopOnEscape={!escapeGoesBack}
					steerByDefault={steerByDefault}
					onEmptyModifierSubmit={onSteerQueued}
					uploading={uploading}
					toolbar={
						target ? (
							<span className="flex h-6 min-w-0 max-w-48 items-center rounded-md border border-border/60 px-2 font-sans text-foreground/70 text-xs">
								<span className="min-w-0 truncate">
									<Trans>to {name}</Trans>
								</span>
							</span>
						) : modes && onSetMode ? (
							<ModePicker
								currentModeId={currentModeId}
								iconOnly={footerTier >= 2}
								modes={modes}
								onSelect={onSetMode}
							/>
						) : undefined
					}
					toolbarEnd={
						target ? undefined : (
							<>
								{sessionUsage && (
									<ContextWindowRing
										usage={sessionUsage}
										onCompact={canCompact ? compact : undefined}
										compactDisabled={blocked || turnRunning}
									>
										{terminalId && (
											<PdevUsage
												terminalId={terminalId}
												workspaceId={workspaceId}
											/>
										)}
									</ContextWindowRing>
								)}
								{configOptions && onSetConfigOption && (
									<ModelPicker
										agentSwitcher={agentSwitcher}
										configOptions={configOptions}
										hideEffortLabel={footerTier >= 1}
										hideModelLabel={footerTier >= 3}
										onOpenChange={changeModelPickerOpen}
										onSelect={onSetConfigOption}
										open={modelPickerOpen}
									/>
								)}
							</>
						)
					}
				/>
			</div>
			{mcpPicker.dialog}
			{status.dialog}
		</div>
	);
});
