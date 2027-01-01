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
import { cn } from "@superset/ui/utils";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useChats } from "renderer/routes/_authenticated/_dashboard/chats/hooks/useChats";
import { PaneGone } from "../PaneGone";
import { ChatMemoryPage } from "./components/ChatMemoryPage";
import { ChatPeoplePage } from "./components/ChatPeoplePage";
import { ChatPluginsPage } from "./components/ChatPluginsPage";
import { ChatTasksPage } from "./components/ChatTasksPage";
import { ChatTools } from "./components/ChatTools";
import { ChatTriggersPage } from "./components/ChatTriggersPage";
import { DevFilter } from "./components/DevFilter";
import { EditDevDialog } from "./components/EditDevDialog";
import { GroupSettingsDialog } from "./components/GroupSettingsDialog";
import { TaskUpdatesPage } from "./components/TaskUpdatesPage";
import { TriggerPage } from "./components/TriggerPage";
import { TASK_UPDATES } from "./constants";
import type { useChatTriggers } from "./hooks/useChatTriggers";
import { useGroupDevPlugins } from "./hooks/useGroupDevPlugins";
import type { ChatTool, DetailsPage } from "./types";

interface ChatDetailsPanelProps {
	state: ChatState;
	chat: Chat;
	title: string;
	now: Date;
	page: DetailsPage;
	/** Shows a choice of the New Tab in its place. */
	onPick: (tool: ChatTool) => void;
	triggers: Pick<
		ReturnType<typeof useChatTriggers>,
		"data" | "isError" | "refetch"
	>;
	/** Opens the page of a trigger, or of TASK_UPDATES. */
	onTrigger: (triggerId: string) => void;
	/** The Dev whose tasks and triggers the lists show, or null or undefined for every Dev's. */
	scope: DevScope | undefined;
	onScope: (scope: DevScope) => void;
	onOpenTask: (taskId: string) => void;
	onToggleTask: (taskId: string) => void;
	/** Shows a message in the main conversation. */
	onShowMessage: (messageId: string) => void;
	/** Opens a thread's tab; absent while the server has no threads. */
	onOpenThread?: (threadId: string) => void;
	onSend: (text: string) => void;
}

/** One page about a chat, in a tab beside its conversation. */
export function ChatDetailsPanel({
	state,
	chat,
	title,
	now,
	page,
	onPick,
	triggers,
	onTrigger,
	scope,
	onScope,
	onOpenTask,
	onToggleTask,
	onShowMessage,
	onOpenThread,
	onSend,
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
	const reloadTriggers = () => void triggers.refetch();
	const pageTitle: Record<DetailsPage["kind"], string> = {
		"new-tab": t({ message: "New Tab" }),
		tasks: t({ message: "Tasks" }),
		triggers: t({ message: "Triggers" }),
		trigger: t({ message: "Trigger" }),
		plugins: t({ message: "Plugins" }),
		memory: t({ message: "Memory" }),
		people: t({ message: "People" }),
	};

	const triggerPage = (triggerId: string) => {
		const activity = {
			chatId: chat.id,
			state,
			now,
			subscribe,
			onOpenTask,
			onShowMessage,
			onOpenThread,
		};
		if (triggerId === TASK_UPDATES)
			return (
				<TaskUpdatesPage
					{...activity}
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
			);
		const trigger = triggers.data?.triggers.find(({ id }) => id === triggerId);
		if (!trigger)
			return triggers.data ? (
				<PaneGone />
			) : (
				<ChatTriggersPage
					list={undefined}
					hasLoadError={triggers.isError}
					onReload={reloadTriggers}
					devs={devs}
					scope={shown}
					devName={null}
					onOpen={onTrigger}
				/>
			);
		const dev = mentionableDevs(state, chat).find(
			({ id }) => id === trigger.devId,
		);
		return (
			<TriggerPage
				{...activity}
				key={trigger.id}
				trigger={trigger}
				onChanged={reloadTriggers}
				onTellDev={
					dev &&
					((text) =>
						onSend(
							isGroup
								? `${mentionToken({ kind: "dev", id: dev.id })} ${text}`
								: text,
						))
				}
			/>
		);
	};

	return (
		<aside
			aria-label={`${title}, ${pageTitle[page.kind]}`}
			className="flex h-full flex-col"
		>
			{page.kind === "trigger" ? (
				triggerPage(page.triggerId)
			) : (
				<div
					className={cn(
						"flex min-h-0 flex-1 flex-col overflow-y-auto pb-6",
						page.kind !== "new-tab" && "pt-3",
					)}
				>
					{(page.kind === "tasks" || page.kind === "triggers") && named && (
						<div className="flex shrink-0 justify-end px-3 pb-1">
							<DevFilter devs={devs} scope={shown} onChange={onScope} />
						</div>
					)}
					{page.kind === "new-tab" && (
						<ChatTools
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
							onPick={onPick}
							dev={direct}
							onEdit={onEdit}
						/>
					)}
					{page.kind === "tasks" && (
						<ChatTasksPage
							state={state}
							tasks={tasksInScope(allTasks, shown)}
							devName={askDev?.name ?? null}
							now={now}
							onOpenTask={onOpenTask}
							onToggle={onToggleTask}
						/>
					)}
					{page.kind === "triggers" && (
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
					{page.kind === "plugins" && (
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
					{page.kind === "memory" && (
						<ChatMemoryPage devs={memoryDevs} chatId={chat.id} named={named} />
					)}
					{page.kind === "people" && (
						<ChatPeoplePage
							state={state}
							chat={chat}
							onEditDev={setEditingDevId}
						/>
					)}
				</div>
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
