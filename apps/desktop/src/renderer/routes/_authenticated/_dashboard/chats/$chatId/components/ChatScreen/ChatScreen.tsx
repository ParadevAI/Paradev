import { Trans, useLingui } from "@lingui/react/macro";
import {
	chatDevs,
	chatRows,
	type DevScope,
	directDev,
	findThread,
	threadOfTask,
	unreadInMain,
} from "@superset/chats-core";
import {
	isNewThread,
	newThreadId,
	type ThreadTalk,
} from "@superset/chats-sync";
import { useNavigate } from "@tanstack/react-router";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useNow } from "renderer/hooks/useNow";
import { StateScreenShell } from "renderer/routes/_authenticated/_dashboard/components/StateScreenShell";
import type { PaneArea } from "renderer/routes/_authenticated/_dashboard/components/WorkspaceSplitLayout";
import { useRightSidebarHotkeys } from "renderer/routes/_authenticated/_dashboard/hooks/useRightSidebarHotkeys";
import { ChatFace } from "../../../components/ChatFace";
import { useChats } from "../../../hooks/useChats";
import {
	chatTabsKey,
	taskIdOfTab,
	taskTab,
	useThreadTabs,
	useThreadTabsStore,
} from "../../../stores/threadTabsStore";
import { chatDraft } from "../../../utils/chatDrafts";
import { useConversation } from "../../hooks/useConversation";
import {
	type Preview,
	type ThreadTarget,
	WorkspacePreviewProvider,
} from "../../providers/WorkspacePreviewProvider";
import { Conversation } from "../Conversation";
import { TaskConversation } from "../TaskConversation";
import { TaskMenu } from "../TaskMenu";
import { ThreadConversation } from "../ThreadConversation";
import { ChatHeader } from "./components/ChatHeader";
import { ChatSidePanel } from "./components/ChatSidePanel";
import { ChatSplitLayout } from "./components/ChatSplitLayout";
import { ThreadsHeader } from "./components/ThreadsHeader";
import { useChatListShortcuts } from "./hooks/useChatListShortcuts";
import { useCloseGonePanes } from "./hooks/useCloseGonePanes";
import { useLinkedThread } from "./hooks/useLinkedThread";
import { useSidePanel } from "./hooks/useSidePanel";
import { useThreadShortcuts } from "./hooks/useThreadShortcuts";
import { useThreadsOnScreen } from "./hooks/useThreadsOnScreen";
import { useThreadTabItems } from "./hooks/useThreadTabItems";
import type { SidePaneData } from "./types";
import { tabOfThread } from "./utils/tabOfThread";

const NOW_TICK_MS = 30_000;

const taskIdOf = (data: SidePaneData) =>
	data.kind === "task" ? data.taskId : null;

interface ChatScreenProps {
	chatId: string;
	/** The task that opens beside the conversation when the chat opens. */
	initialTaskId?: string;
	/** The thread a link led to, or `MAIN_CONVERSATION`. */
	linkedThreadId?: string;
	/** The linked conversation is in front. */
	onThreadShown?: () => void;
}

export function ChatScreen({
	chatId,
	initialTaskId,
	linkedThreadId,
	onThreadShown,
}: ChatScreenProps) {
	const { t } = useLingui();
	const chats = useChats();
	const now = useNow(NOW_TICK_MS);
	const navigate = useNavigate();
	const [scope, setScope] = useState<DevScope | undefined>(undefined);

	const state = chats?.state ?? null;
	const live = chats?.live;
	const dispatch = chats?.dispatch;
	const threadSync = chats?.threadSync;
	const chat = state?.chats.find((candidate) => candidate.id === chatId);

	const hasThreads = !!state?.threads;
	const tabsKey = chatTabsKey(state?.meId ?? "", chatId);
	const kept = useThreadTabs(tabsKey);
	const isLoaded = state !== null;
	const panel = useSidePanel({ key: tabsKey, chatId, enabled: isLoaded });
	const { openPane, closePanes, setOpen: setPanelOpen, uncoverChat } = panel;
	const isCovered = panel.mode === "expanded";
	const tasks = state?.tasks;
	const tabs = useMemo(
		() =>
			hasThreads
				? kept.tabs.filter((tab) => {
						const taskId = taskIdOfTab(tab);
						return !taskId || tasks?.some((task) => task.id === taskId);
					})
				: [],
		[hasThreads, kept.tabs, tasks],
	);
	const activeTab =
		kept.active && tabs.includes(kept.active) ? kept.active : null;
	const addTab = useThreadTabsStore((store) => store.openTab);
	const openTab = useCallback(
		(tab: string) => {
			uncoverChat();
			addTab(tabsKey, tab);
		},
		[uncoverChat, addTab, tabsKey],
	);
	const showTab = useThreadTabsStore((store) => store.showTab);
	const show = useCallback(
		(tab: string | null) => {
			uncoverChat();
			showTab(tabsKey, tab);
		},
		[uncoverChat, showTab, tabsKey],
	);
	const closeTab = useThreadTabsStore((store) => store.closeTab);
	const close = useCallback(
		(tab: string) => closeTab(tabsKey, tab),
		[closeTab, tabsKey],
	);
	const dropTab = useThreadTabsStore((store) => store.dropTab);
	const drop = useCallback(
		(tab: string) => dropTab(tabsKey, tab),
		[dropTab, tabsKey],
	);
	const replaceTab = useThreadTabsStore((store) => store.replaceTab);
	useEffect(() => {
		for (const tab of tabs) {
			const by = tabOfThread(state, tab);
			if (by !== tab) replaceTab(tab, by);
		}
	}, [state, tabs, replaceTab]);
	const activeTaskId = activeTab
		? (taskIdOfTab(activeTab) ??
			(state && findThread(state, activeTab)?.taskId) ??
			null)
		: null;
	const activeTask = state?.tasks.find((task) => task.id === activeTaskId);

	const openedTaskId = useRef<string | null>(null);
	useEffect(() => {
		if (!isLoaded || !initialTaskId || openedTaskId.current === initialTaskId)
			return;
		openedTaskId.current = initialTaskId;
		if (initialTaskId !== activeTaskId)
			openPane({ kind: "task", taskId: initialTaskId }, { focus: false });
	}, [isLoaded, initialTaskId, activeTaskId, openPane]);

	const stateRef = useRef(state);
	stateRef.current = state;
	const openThread = useCallback(
		(target: ThreadTarget) => {
			if (target.chatId !== chatId) {
				void navigate({
					to: "/chats/$chatId",
					params: { chatId: target.chatId },
					search: { thread: target.threadId },
				});
				return;
			}
			openTab(tabOfThread(stateRef.current, target.threadId));
		},
		[navigate, openTab, chatId],
	);
	const openOwnThread = useCallback(
		(threadId: string) => openThread({ chatId, threadId }),
		[openThread, chatId],
	);
	const showMain = useCallback(() => show(null), [show]);
	useLinkedThread({
		enabled: hasThreads,
		threadId: linkedThreadId,
		onOpen: openOwnThread,
		onShowMain: showMain,
		onShown: onThreadShown,
	});

	const openInMessages = useMemo(
		() => ({
			details: ({ id }: { id: string }) =>
				openPane({ kind: "message", messageId: id }),
			openTask: (taskId: string) => {
				if (taskId !== activeTaskId) openPane({ kind: "task", taskId });
			},
			openTrigger: (triggerId: string) =>
				openPane({ kind: "trigger", triggerId }),
		}),
		[openPane, activeTaskId],
	);
	// A task is in one place: in the center, it leaves the side panel.
	useLayoutEffect(() => {
		if (activeTaskId) closePanes((data) => taskIdOf(data) === activeTaskId);
	}, [activeTaskId, closePanes]);
	useCloseGonePanes({ items: tasks, idOf: taskIdOf, closePanes });
	const [isThreadListOpen, setThreadListOpen] = useState(false);
	const preview = useMemo<Preview>(
		() => ({
			openWorkspace: (workspaceId) =>
				openPane({ kind: "workspace", workspaceId }),
			openPage: (slug) => openPane({ kind: "page", slug }),
			openThread: hasThreads ? openThread : undefined,
			toggleThreadList: hasThreads
				? () => setThreadListOpen((isOpen) => !isOpen)
				: undefined,
		}),
		[hasThreads, openThread, openPane],
	);

	const watchChat = chats?.watchChat;
	useEffect(() => {
		watchChat?.(chatId);
		return () => watchChat?.(null);
	}, [watchChat, chatId]);

	const readsMain = activeTab === null && !isCovered;
	useEffect(() => {
		if (!live) return;
		const view = () =>
			live.reads.view({
				active: document.hasFocus(),
				groupId: readsMain ? chatId : null,
			});
		view();
		window.addEventListener("focus", view);
		window.addEventListener("blur", view);
		return () => {
			window.removeEventListener("focus", view);
			window.removeEventListener("blur", view);
			live.reads.view({ active: false, groupId: null });
		};
	}, [live, chatId, readsMain]);

	const threadOf = (taskId: string | null | undefined) =>
		(state && taskId && threadOfTask(state, taskId)?.id) || null;
	useThreadsOnScreen({
		threadIds: [
			isCovered ? null : activeTask ? threadOf(activeTask.id) : activeTab,
			...panel.inFront.map((data) => threadOf(taskIdOf(data))),
		].filter((id): id is string => !!id && !isNewThread(id)),
		watch: hasThreads ? chats?.watchThreads : undefined,
		threadSync,
	});

	const chatIds = useMemo(
		() =>
			state
				? [...chatRows(state, "devs"), ...chatRows(state, "groups")].map(
						(row) => row.chat.id,
					)
				: [],
		[state],
	);
	useChatListShortcuts({
		chatIds,
		activeChatId: chatId,
		onOpen: (id) =>
			void navigate({ to: "/chats/$chatId", params: { chatId: id } }),
	});

	const chatRef = useRef<HTMLDivElement>(null);
	const mainPlace = useRef<number | null>(null);
	const activeAreaRef = useRef<PaneArea>("center");
	const [activeArea, setActiveArea] = useState<PaneArea>("center");
	const isSideFocused = panel.isOpen && activeArea === "right";
	const startThread = () => {
		const closed = useThreadTabsStore.getState().closedNew[tabsKey];
		const unsent = closed?.findLast(
			(id) =>
				!tabs.includes(id) && (chatDraft(id) || state?.threadMessages?.[id]),
		);
		openTab(unsent ?? newThreadId());
	};
	const closeActive = activeTab ? () => close(activeTab) : undefined;
	useThreadShortcuts({
		enabled: hasThreads,
		tabs,
		active: activeTab,
		onShow: show,
		onClose: isSideFocused ? panel.closeFocused : closeActive,
		onCloseTab: isSideFocused ? panel.closeTab : closeActive,
		onNew: startThread,
	});
	useRightSidebarHotkeys({
		focusCenter: useCallback(
			() =>
				[
					...(chatRef.current?.querySelectorAll<HTMLElement>(
						'[role="textbox"]',
					) ?? []),
				]
					.at(-1)
					?.focus(),
			[],
		),
		rightStore: panel.store,
		enabled: isLoaded,
		isOpen: panel.isOpen,
		isExpanded: isCovered,
		open: useCallback(() => setPanelOpen(true), [setPanelOpen]),
		activeAreaRef,
	});
	const tabItems = useThreadTabItems({
		state,
		chat,
		tabs,
		active: activeTab,
		look: threadSync?.look,
		onGone: drop,
	});
	const loadMoreThreads = useCallback(
		() => threadSync?.loadMore(chatId) ?? Promise.resolve(),
		[threadSync, chatId],
	);

	const talk = useMemo<ThreadTalk | undefined>(
		() =>
			live &&
			dispatch && {
				dispatch,
				files: live.files,
				typing: live.typing,
				loadOlder: () => live.loadOlderMessages(chatId),
			},
		[live, dispatch, chatId],
	);
	const main = useConversation({ state, chatId, talk, open: openInMessages });
	const { messages, jumpTo } = main;
	const events = useMemo(
		() => messages.filter((message) => message.event),
		[messages],
	);

	if (!chats || !state || !live || !dispatch) return <StateScreenShell />;
	if (!chat) {
		return (
			<StateScreenShell>
				<div className="flex h-full items-center justify-center text-sm text-muted-foreground">
					<Trans>Chat not found</Trans>
				</div>
			</StateScreenShell>
		);
	}

	const agent = directDev(state, chat);
	const title = agent?.name ?? chat.title;
	const groupDevName =
		chat.kind === "group"
			? chatDevs(state, chat).find((dev) => dev.kind === "group")?.name
			: undefined;
	const takesFocusKey = !panel.inFront.some(({ kind }) => kind === "workspace");
	const header = {
		state,
		chat,
		title,
		now,
		isPanelOpen: panel.isOpen,
		onTogglePanel: panel.toggle,
		isCovered,
	};

	return (
		<WorkspacePreviewProvider value={preview}>
			<ChatSplitLayout
				chatRef={chatRef}
				mode={panel.mode}
				activeAreaRef={activeAreaRef}
				onActiveAreaChange={setActiveArea}
				side={
					<ChatSidePanel
						panel={panel}
						isFocused={isSideFocused}
						state={state}
						chat={chat}
						title={title}
						now={now}
						chats={chats}
						findMessage={(messageId) =>
							[
								messages,
								...Object.values(state.threadMessages ?? {}).map(
									(held) => held.messages,
								),
							]
								.flat()
								.find(({ id }) => id === messageId)
						}
						scope={scope}
						onScope={setScope}
						open={openInMessages}
						openPane={openPane}
						onExpandTask={
							hasThreads ? (taskId) => openTab(taskTab(taskId)) : undefined
						}
						onOpenThread={hasThreads ? openOwnThread : undefined}
						onShowMessage={(messageId) => {
							showMain();
							jumpTo(messageId);
						}}
						onSend={(text) => {
							showMain();
							dispatch({ type: "send", chatId, text });
						}}
					/>
				}
			>
				{hasThreads ? (
					<ThreadsHeader
						{...header}
						unread={readsMain ? 0 : (unreadInMain(state).get(chatId) ?? 0)}
						tabs={tabItems}
						activeTab={activeTab}
						isDimmed={isSideFocused}
						onShowTab={show}
						onCloseTab={close}
						onNewThread={startThread}
						onOpenThread={openOwnThread}
						onLoadThread={chats.threadSync.open}
						onLoadMoreThreads={loadMoreThreads}
						isListOpen={isThreadListOpen}
						onListOpenChange={setThreadListOpen}
					/>
				) : (
					<ChatHeader {...header} events={events} onTalk={main.actions.reply} />
				)}
				{activeTab && activeTask ? (
					<TaskConversation
						key={activeTask.id}
						state={state}
						chat={chat}
						task={activeTask}
						menu={
							<TaskMenu
								state={state}
								task={activeTask}
								taskActions={chats.taskActions}
								onDelete={() => drop(activeTab)}
							/>
						}
						chats={chats}
						now={now}
						open={openInMessages}
						takesFocusKey={takesFocusKey}
					/>
				) : activeTab ? (
					<ThreadConversation
						key={activeTab}
						state={state}
						chat={chat}
						threadId={activeTab}
						onGone={drop}
						chats={chats}
						now={now}
						open={openInMessages}
						takesFocusKey={takesFocusKey}
					/>
				) : (
					<Conversation
						state={state}
						chat={chat}
						controls={main}
						turns={chats.turns}
						now={now}
						draftKey={chatId}
						scrollPlace={mainPlace}
						placeholder={
							groupDevName
								? t({
										message: `Message ${title}, or @${groupDevName} to ask its Dev`,
									})
								: t({ message: `Message ${title}` })
						}
						takesFocusKey={takesFocusKey}
						intro={
							<div className="flex flex-col items-center gap-2 px-8 pt-12 pb-4 text-center">
								<ChatFace chat={chat} size={60} />
								<h2 className="max-w-full truncate text-[22px] leading-tight font-semibold tracking-[-0.02em]">
									{title}
								</h2>
								{agent?.description && (
									<p className="max-w-md text-sm text-muted-foreground">
										{agent.description}
									</p>
								)}
							</div>
						}
					/>
				)}
			</ChatSplitLayout>
		</WorkspacePreviewProvider>
	);
}
