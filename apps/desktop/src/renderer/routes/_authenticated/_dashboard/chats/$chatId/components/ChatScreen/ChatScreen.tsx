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
import { ChatDetailsPanel, type InfoPage } from "../ChatDetailsPanel";
import { Conversation } from "../Conversation";
import { MessageDetailsPanel } from "../MessageDetailsPanel";
import { PagePanel } from "../PagePanel";
import { TaskConversation } from "../TaskConversation";
import { TaskMenu } from "../TaskMenu";
import { TaskPanel } from "../TaskPanel";
import { TaskThreadPanel } from "../TaskThreadPanel";
import { ThreadConversation } from "../ThreadConversation";
import { WorkspaceChatPanel } from "../WorkspaceChatPanel";
import { ChatHeader } from "./components/ChatHeader";
import { ChatSidePanel } from "./components/ChatSidePanel";
import { ThreadsHeader } from "./components/ThreadsHeader";
import { useChatListShortcuts } from "./hooks/useChatListShortcuts";
import { useLinkedThread } from "./hooks/useLinkedThread";
import { useThreadShortcuts } from "./hooks/useThreadShortcuts";
import { useThreadsOnScreen } from "./hooks/useThreadsOnScreen";
import { useThreadTabItems } from "./hooks/useThreadTabItems";
import { useChatSidePanelStore } from "./stores/chatSidePanelStore";
import type { Panel } from "./types";
import { tabOfThread } from "./utils/tabOfThread";

const NOW_TICK_MS = 30_000;

interface ChatScreenProps {
	chatId: string;
	/** The task whose panel is open when the chat opens. */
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
	const [panel, setPanel] = useState<Panel | null>(() =>
		initialTaskId ? { kind: "task", id: initialTaskId } : null,
	);
	const page = useChatSidePanelStore((store) => store.page);
	const setPage = useChatSidePanelStore((store) => store.setPage);
	const [triggerId, setTriggerId] = useState<string | null>(null);
	const [scope, setScope] = useState<DevScope | undefined>(undefined);
	const openPage = useCallback(
		(next: InfoPage) => {
			setPage(next);
			setPanel({ kind: "info" });
		},
		[setPage],
	);

	const state = chats?.state ?? null;
	const live = chats?.live;
	const dispatch = chats?.dispatch;
	const threadSync = chats?.threadSync;
	const chat = state?.chats.find((candidate) => candidate.id === chatId);

	const hasThreads = !!state?.threads;
	const tabsKey = chatTabsKey(state?.meId ?? "", chatId);
	const kept = useThreadTabs(tabsKey);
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
	const openTab = useThreadTabsStore((store) => store.openTab);
	const showTab = useThreadTabsStore((store) => store.showTab);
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
	const show = (tab: string | null) => showTab(tabsKey, tab);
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
			openTab(tabsKey, tabOfThread(stateRef.current, target.threadId));
		},
		[navigate, openTab, chatId, tabsKey],
	);
	const openOwnThread = useCallback(
		(threadId: string) => openThread({ chatId, threadId }),
		[openThread, chatId],
	);
	const showMain = useCallback(
		() => showTab(tabsKey, null),
		[showTab, tabsKey],
	);
	useLinkedThread({
		enabled: hasThreads,
		threadId: linkedThreadId,
		onOpen: openOwnThread,
		onShowMain: showMain,
		onShown: onThreadShown,
	});

	const openInMessages = useMemo(
		() => ({
			details: ({ id }: { id: string }) => setPanel({ kind: "message", id }),
			openTask: (id: string) => {
				if (id !== activeTaskId) setPanel({ kind: "task", id });
			},
			openTrigger: (id: string) => {
				setTriggerId(id);
				openPage("triggers");
			},
		}),
		[openPage, activeTaskId],
	);
	// A task is in one place: in the center, it leaves the panel.
	const isInCenter = panel?.kind === "task" && panel.id === activeTaskId;
	useLayoutEffect(() => {
		if (isInCenter) openPage("tasks");
	}, [isInCenter, openPage]);
	const [isThreadListOpen, setThreadListOpen] = useState(false);
	const preview = useMemo<Preview>(
		() => ({
			openWorkspace: (id) => setPanel({ kind: "workspace", id }),
			openPage: (slug) => setPanel({ kind: "page", slug }),
			openThread: hasThreads ? openThread : undefined,
			toggleThreadList: hasThreads
				? () => setThreadListOpen((isOpen) => !isOpen)
				: undefined,
		}),
		[hasThreads, openThread],
	);

	const watchChat = chats?.watchChat;
	useEffect(() => {
		watchChat?.(chatId);
		return () => watchChat?.(null);
	}, [watchChat, chatId]);

	const readsMain = activeTab === null;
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
			activeTask ? threadOf(activeTask.id) : activeTab,
			panel?.kind === "task" ? threadOf(panel.id) : null,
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

	const rowRef = useRef<HTMLDivElement>(null);
	const chatRef = useRef<HTMLDivElement>(null);
	const mainPlace = useRef<number | null>(null);
	const startThread = () => {
		const closed = useThreadTabsStore.getState().closedNew[tabsKey];
		const unsent = closed?.findLast(
			(id) =>
				!tabs.includes(id) && (chatDraft(id) || state?.threadMessages?.[id]),
		);
		openTab(tabsKey, unsent ?? newThreadId());
	};
	useThreadShortcuts({
		enabled: hasThreads,
		// A workspace beside the chat has tabs of its own; the chat's other panels have none.
		chatRef: panel?.kind === "workspace" ? chatRef : rowRef,
		tabs,
		active: activeTab,
		onShow: show,
		onClose: close,
		onNew: startThread,
	});
	const tabItems = useThreadTabItems({
		state,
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

	if (!chats || !state) return <StateScreenShell />;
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
	const detailedMessage =
		panel?.kind === "message"
			? [
					messages,
					...Object.values(state.threadMessages ?? {}).map(
						(held) => held.messages,
					),
				]
					.flat()
					.find((message) => message.id === panel.id)
			: undefined;
	const openTask =
		panel?.kind === "task"
			? state.tasks.find((task) => task.id === panel.id)
			: undefined;
	const closePanel = () => setPanel(null);
	const takesFocusKey = panel?.kind !== "workspace";

	const sidePanel =
		panel?.kind === "workspace" ? (
			<WorkspaceChatPanel
				key={panel.id}
				workspaceId={panel.id}
				onClose={closePanel}
			/>
		) : panel?.kind === "page" ? (
			<PagePanel slug={panel.slug} onClose={closePanel} />
		) : detailedMessage && live ? (
			<MessageDetailsPanel
				state={state}
				message={detailedMessage}
				load={live.messageDetails}
				showsWork={
					!!detailedMessage.authorDevId &&
					chats.showsWork(detailedMessage.authorDevId)
				}
				onClose={closePanel}
			/>
		) : openTask && live && hasThreads ? (
			<TaskThreadPanel
				key={openTask.id}
				state={state}
				chat={chat}
				task={openTask}
				chats={chats}
				now={now}
				open={openInMessages}
				onExpand={() => openTab(tabsKey, taskTab(openTask.id))}
				onBack={() => openPage("tasks")}
				onClose={closePanel}
			/>
		) : openTask && live ? (
			<TaskPanel
				key={openTask.id}
				state={state}
				task={openTask}
				taskActions={chats.taskActions}
				subscribe={live.subscribe}
				live={chats.turns}
				now={now}
				onBack={() => openPage("tasks")}
				onClose={closePanel}
			/>
		) : panel?.kind === "info" ? (
			<ChatDetailsPanel
				state={state}
				chat={chat}
				title={title}
				now={now}
				page={page}
				onPage={setPage}
				triggerId={triggerId}
				onTrigger={setTriggerId}
				scope={scope}
				onScope={setScope}
				onOpenTask={openInMessages.openTask}
				onShowMessage={(id) => {
					showMain();
					jumpTo(id);
				}}
				onOpenThread={hasThreads ? openOwnThread : undefined}
				onSend={(text) => {
					showMain();
					dispatch?.({ type: "send", chatId, text });
				}}
				onToggleTask={(taskId) => dispatch?.({ type: "toggle-task", taskId })}
				onClose={closePanel}
			/>
		) : null;
	const headerPanel = {
		isPanelOpen: sidePanel !== null,
		onTogglePanel: () => (sidePanel ? closePanel() : openPage(page)),
	};

	return (
		<WorkspacePreviewProvider value={preview}>
			<div
				ref={rowRef}
				className="flex h-full w-full min-w-0 flex-1 overflow-hidden"
			>
				<div
					ref={chatRef}
					className="flex min-w-0 flex-1 flex-col overflow-hidden"
				>
					{hasThreads ? (
						<ThreadsHeader
							{...headerPanel}
							state={state}
							chat={chat}
							title={title}
							unread={readsMain ? 0 : (unreadInMain(state).get(chatId) ?? 0)}
							tabs={tabItems}
							activeTab={activeTab}
							onShowTab={show}
							onCloseTab={close}
							onNewThread={startThread}
							now={now}
							onOpenThread={openOwnThread}
							onLoadThread={chats.threadSync.open}
							onLoadMoreThreads={loadMoreThreads}
							isListOpen={isThreadListOpen}
							onListOpenChange={setThreadListOpen}
						/>
					) : (
						<ChatHeader
							{...headerPanel}
							state={state}
							chat={chat}
							title={title}
							events={events}
							now={now}
							onTalk={main.actions.reply}
						/>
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
				</div>
				{sidePanel && (
					<ChatSidePanel containerRef={rowRef}>{sidePanel}</ChatSidePanel>
				)}
			</div>
		</WorkspacePreviewProvider>
	);
}
