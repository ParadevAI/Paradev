import { useLingui } from "@lingui/react/macro";
import {
	type Chat,
	type ChatState,
	canOpenFolder,
	chatDevs,
	type DevScope,
	infoScope,
	mentionableDevs,
	mentionToken,
	tasksInScope,
	tasksOf,
} from "@superset/chats-core";
import type { DevPatch } from "@superset/chats-sync";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { LuX } from "react-icons/lu";
import { useChats } from "renderer/routes/_authenticated/_dashboard/chats/hooks/useChats";
import { ChatFace } from "../../../components/ChatFace";
import { SidePanelHeader } from "../SidePanelHeader";
import { ChatIdentity } from "./components/ChatIdentity";
import { ChatMemoryPage } from "./components/ChatMemoryPage";
import { ChatPeoplePage } from "./components/ChatPeoplePage";
import { ChatPluginsPage } from "./components/ChatPluginsPage";
import { ChatTasksPage } from "./components/ChatTasksPage";
import { ChatTriggersPage } from "./components/ChatTriggersPage";
import { DevFilter } from "./components/DevFilter";
import { EditDevDialog } from "./components/EditDevDialog";
import { GroupSettingsDialog } from "./components/GroupSettingsDialog";
import { TaskUpdatesPage } from "./components/TaskUpdatesPage";
import { ToolCards } from "./components/ToolCards";
import { TriggerPage } from "./components/TriggerPage";
import { TASK_UPDATES } from "./constants";
import { useChatTriggers } from "./hooks/useChatTriggers";
import { useGroupDevPlugins } from "./hooks/useGroupDevPlugins";
import type { InfoPage } from "./types";

interface ChatDetailsPanelProps {
	state: ChatState;
	chat: Chat;
	title: string;
	now: Date;
	page: InfoPage;
	onPage: (page: InfoPage) => void;
	/** The trigger whose page shows in place of the list, or TASK_UPDATES. */
	triggerId: string | null;
	onTrigger: (triggerId: string | null) => void;
	/** The Dev whose tasks and triggers the panel's lists show, or null or undefined for every Dev's. */
	scope: DevScope | undefined;
	onScope: (scope: DevScope) => void;
	onOpenTask: (taskId: string) => void;
	onToggleTask: (taskId: string) => void;
	/** Shows a message in the thread. */
	onShowMessage: (messageId: string) => void;
	/** Opens a thread's tab; absent while the server has no threads. */
	onOpenThread?: (threadId: string) => void;
	onSend: (text: string) => void;
	onClose: () => void;
}

/**
 * The chat beside its conversation. It opens on a home, the chat's face and
 * name over a card for each page, and a page opens under a compact header
 * that leads back. With two or more Devs, a filter in the header of Tasks and
 * of Triggers narrows the list to one Dev's. A trigger opens its own page.
 */
export function ChatDetailsPanel({
	state,
	chat,
	title,
	now,
	page,
	onPage,
	triggerId,
	onTrigger,
	scope,
	onScope,
	onOpenTask,
	onToggleTask,
	onShowMessage,
	onOpenThread,
	onSend,
	onClose,
}: ChatDetailsPanelProps) {
	const { t } = useLingui();
	const chats = useChats();
	const navigate = useNavigate();
	const [editingDevId, setEditingDevId] = useState<string | null>(null);
	const [isEditingGroup, setEditingGroup] = useState(false);
	const editingDev = editingDevId ? state.devs[editingDevId] : undefined;
	const saveDev = async (devId: string, patch: DevPatch) =>
		(await chats?.actions.updateDev(devId, patch)) ?? false;

	const isGroup = chat.kind === "group";
	const devs = chatDevs(state, chat);
	const shown = infoScope(devs, scope);
	const allTasks = tasksOf(state, chat.id);
	const subscribe = chats?.live.subscribe ?? null;
	const triggers = useChatTriggers({ chatId: chat.id, now, subscribe });
	const groupPlugins = useGroupDevPlugins({
		chatId: chat.id,
		isGroup,
		subscribe,
	});
	const pluginDevs = devs.filter((dev) => dev.plugins !== undefined);
	const memoryDevs = devs.filter((dev) => canOpenFolder(dev, state.meId));
	const named = devs.length > 1;
	const askDev =
		devs.find((dev) => dev.id === shown) ??
		devs.find((dev) => dev.kind === "group") ??
		devs[0];
	const direct = chat.kind === "direct" ? devs[0] : undefined;
	const onEdit = isGroup
		? chat.ownerIds.includes(state.meId)
			? () => setEditingGroup(true)
			: undefined
		: direct?.descriptionText !== undefined
			? () => setEditingDevId(direct.id)
			: undefined;
	const openTriggerId = page === "triggers" ? triggerId : null;
	const openTrigger = triggers.data?.triggers.find(
		({ id }) => id === openTriggerId,
	);
	const openTriggerDev = mentionableDevs(state, chat).find(
		({ id }) => id === openTrigger?.devId,
	);
	const reloadTriggers = () => void triggers.refetch();
	const openTriggerPage = {
		chatId: chat.id,
		state,
		now,
		subscribe,
		onOpenTask,
		onShowMessage,
		onOpenThread,
		onBack: () => onTrigger(null),
		onClose,
	};
	const pageTitle: Record<Exclude<InfoPage, "home">, string> = {
		tasks: t({ message: "Tasks" }),
		triggers: t({ message: "Triggers" }),
		plugins: t({ message: "Plugins" }),
		memory: t({ message: "Memory" }),
		people: t({ message: "People" }),
	};

	return (
		<aside
			aria-label={page === "home" ? title : `${title}, ${pageTitle[page]}`}
			className="flex h-full flex-col"
		>
			{openTrigger ? (
				<TriggerPage
					{...openTriggerPage}
					key={openTrigger.id}
					trigger={openTrigger}
					onChanged={reloadTriggers}
					onTellDev={
						openTriggerDev &&
						((text) =>
							onSend(
								isGroup
									? `${mentionToken({ kind: "dev", id: openTriggerDev.id })} ${text}`
									: text,
							))
					}
				/>
			) : openTriggerId === TASK_UPDATES ? (
				<TaskUpdatesPage
					{...openTriggerPage}
					devId={shown}
					named={named && shown === null}
					today={
						triggers.data?.taskUpdates
							.filter(({ devId }) =>
								shown === null
									? devs.some(({ id }) => id === devId)
									: devId === shown,
							)
							.reduce((sum, { today }) => sum + today, 0) ?? 0
					}
				/>
			) : (
				<>
					{page === "home" ? (
						<div className="flex h-12 shrink-0 items-center justify-end px-3">
							<button
								type="button"
								aria-label={t({ message: "Close" })}
								onClick={onClose}
								className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-hover hover:text-foreground"
							>
								<LuX className="size-4" />
							</button>
						</div>
					) : (
						<SidePanelHeader
							parent={
								<>
									<ChatFace chat={chat} size={18} className="shrink-0" />
									<span className="truncate">{title}</span>
								</>
							}
							parentClassName="min-w-8 max-w-40 shrink-[100]"
							title={pageTitle[page]}
							onParent={() => onPage("home")}
							onClose={onClose}
						>
							{(page === "tasks" || page === "triggers") && devs.length > 1 && (
								<DevFilter devs={devs} scope={shown} onChange={onScope} />
							)}
						</SidePanelHeader>
					)}
					<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-6">
						{page === "home" && (
							<ChatIdentity
								chat={chat}
								title={title}
								description={direct?.description}
								onEdit={onEdit}
							/>
						)}
						{page === "home" && (
							<ToolCards
								openTasks={
									allTasks.filter((task) => task.status !== "done").length
								}
								activeTriggers={
									triggers.data?.triggers.filter(
										({ enabled, devId }) =>
											enabled && devs.some((dev) => dev.id === devId),
									).length ?? null
								}
								plugins={
									pluginDevs.length === 0 && !groupPlugins.data
										? null
										: pluginDevs.reduce(
												(sum, dev) =>
													sum +
													(dev.plugins?.length ?? 0) +
													(dev.paradevAccess ? 1 : 0),
												groupPlugins.data?.length ?? 0,
											)
								}
								people={chat.memberIds.length}
								devs={devs.length}
								onOpen={onPage}
							/>
						)}
						{page === "tasks" && (
							<ChatTasksPage
								state={state}
								tasks={tasksInScope(allTasks, shown)}
								devName={askDev?.name ?? null}
								now={now}
								onOpenTask={onOpenTask}
								onToggle={onToggleTask}
							/>
						)}
						{page === "triggers" && (
							<ChatTriggersPage
								list={triggers.data}
								hasLoadError={triggers.isError}
								onReload={reloadTriggers}
								devs={devs}
								scope={shown}
								devName={askDev?.name ?? null}
								onOpen={onTrigger}
							/>
						)}
						{page === "plugins" && (
							<ChatPluginsPage
								devs={devs}
								named={named}
								meId={state.meId}
								isGroupOwner={chat.ownerIds.includes(state.meId)}
								groupPlugins={groupPlugins.data}
								hasGroupLoadError={groupPlugins.isError}
								onReloadGroup={() => groupPlugins.refetch()}
								onSave={saveDev}
							/>
						)}
						{page === "memory" && (
							<ChatMemoryPage
								devs={memoryDevs}
								chatId={chat.id}
								named={named}
							/>
						)}
						{page === "people" && (
							<ChatPeoplePage
								state={state}
								chat={chat}
								onEditDev={setEditingDevId}
							/>
						)}
					</div>
				</>
			)}
			{isEditingGroup && (
				<GroupSettingsDialog
					title={chat.title}
					onOpenChange={setEditingGroup}
					onRename={(next) => chats?.actions.renameGroup(chat.id, next)}
					onDelete={async () => {
						const deleted =
							(await chats?.actions.deleteGroup(chat.id)) ?? false;
						if (deleted) void navigate({ to: "/chats" });
						return deleted;
					}}
				/>
			)}
			{editingDev && (
				<EditDevDialog
					key={editingDev.id}
					dev={editingDev}
					onOpenChange={(open) => {
						if (!open) setEditingDevId(null);
					}}
					onSave={(patch) => saveDev(editingDev.id, patch)}
					onDelete={
						editingDev.kind === "custom" && editingDev.ownerId === state.meId
							? async () => {
									const deleted =
										(await chats?.actions.deleteAgent(editingDev.id)) ?? false;
									if (deleted && chat.kind === "direct") {
										void navigate({ to: "/chats" });
									}
									return deleted;
								}
							: undefined
					}
				/>
			)}
		</aside>
	);
}
