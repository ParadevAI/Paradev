import { useLingui } from "@lingui/react/macro";
import {
	type Chat,
	type ChatState,
	canOpenFolder,
	chatDevs,
	type DevScope,
	infoScope,
	tasksInScope,
	tasksOf,
} from "@superset/chats-core";
import type { DevPatch } from "@superset/chats-sync";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { LuX } from "react-icons/lu";
import { DevPluginsDialog } from "renderer/routes/_authenticated/_dashboard/chats/components/DevPluginsDialog";
import { useChats } from "renderer/routes/_authenticated/_dashboard/chats/hooks/useChats";
import { ChatIdentity } from "./components/ChatIdentity";
import { ChatMemoryPage } from "./components/ChatMemoryPage";
import { ChatPeoplePage } from "./components/ChatPeoplePage";
import { ChatPluginsPage } from "./components/ChatPluginsPage";
import { ChatTasksPage } from "./components/ChatTasksPage";
import { DevScopePicker } from "./components/DevScopePicker";
import { EditDevDialog } from "./components/EditDevDialog";
import { GroupSettingsDialog } from "./components/GroupSettingsDialog";
import { PanelHeader } from "./components/PanelHeader";
import { ToolCards } from "./components/ToolCards";
import type { InfoPage } from "./types";

interface ChatDetailsPanelProps {
	state: ChatState;
	chat: Chat;
	title: string;
	now: Date;
	page: InfoPage;
	onPage: (page: InfoPage) => void;
	/** The Dev the viewer picked to show, or null for All; undefined before a pick. */
	scope: DevScope | undefined;
	onScope: (scope: DevScope) => void;
	onOpenTask: (taskId: string) => void;
	onToggleTask: (taskId: string) => void;
	onClose: () => void;
}

/**
 * The chat beside its conversation. It opens on a home, the chat's face and
 * name over a card for each page, and a page opens under a compact header
 * that leads back. With two or more Devs, a picker says whose tasks, plugins
 * and memory show.
 */
export function ChatDetailsPanel({
	state,
	chat,
	title,
	now,
	page,
	onPage,
	scope,
	onScope,
	onOpenTask,
	onToggleTask,
	onClose,
}: ChatDetailsPanelProps) {
	const { t } = useLingui();
	const chats = useChats();
	const navigate = useNavigate();
	const [editingDevId, setEditingDevId] = useState<string | null>(null);
	const [isEditingGroup, setEditingGroup] = useState(false);
	const [pluginsOfId, setPluginsOfId] = useState<string | null>(null);
	const editingDev = editingDevId ? state.devs[editingDevId] : undefined;
	const pluginsOf = pluginsOfId ? state.devs[pluginsOfId] : undefined;
	const saveDev = async (devId: string, patch: DevPatch) =>
		(await chats?.actions.updateDev(devId, patch)) ?? false;

	const isGroup = chat.kind === "group";
	const devs = chatDevs(state, chat);
	const shown = infoScope(devs, scope);
	const shownDevs =
		shown === null ? devs : devs.filter((dev) => dev.id === shown);
	const tasks = tasksInScope(tasksOf(state, chat.id), shown);
	const pluginDevs = shownDevs.filter((dev) => dev.plugins !== undefined);
	const memoryDevs = shownDevs.filter((dev) => canOpenFolder(dev, state.meId));
	const askDev =
		shownDevs.length === 1
			? shownDevs[0]
			: (devs.find((dev) => dev.kind === "group") ?? devs[0]);
	const direct = chat.kind === "direct" ? devs[0] : undefined;
	const onEdit = isGroup
		? chat.ownerIds.includes(state.meId)
			? () => setEditingGroup(true)
			: undefined
		: direct?.descriptionText !== undefined
			? () => setEditingDevId(direct.id)
			: undefined;
	const pageTitle: Record<Exclude<InfoPage, "home">, string> = {
		tasks: t({ message: "Tasks" }),
		plugins: t({ message: "Plugins" }),
		memory: t({ message: "Memory" }),
		people: t({ message: "People" }),
	};

	return (
		<aside
			aria-label={page === "home" ? title : `${title}, ${pageTitle[page]}`}
			className="flex h-full w-80 shrink-0 flex-col border-border border-l"
		>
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
				<PanelHeader
					chat={chat}
					title={title}
					pageTitle={pageTitle[page]}
					onHome={() => onPage("home")}
					onClose={onClose}
				/>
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
				{devs.length > 1 && page !== "people" && (
					<DevScopePicker devs={devs} scope={shown} onChange={onScope} />
				)}
				{page === "home" && (
					<ToolCards
						openTasks={tasks.filter((task) => task.status !== "done").length}
						plugins={
							pluginDevs.length === 0
								? null
								: pluginDevs.reduce(
										(sum, dev) =>
											sum +
											(dev.plugins?.length ?? 0) +
											(dev.paradevAccess ? 1 : 0),
										0,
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
						tasks={tasks}
						devName={askDev?.name ?? null}
						now={now}
						onOpenTask={onOpenTask}
						onToggle={onToggleTask}
					/>
				)}
				{page === "plugins" && (
					<ChatPluginsPage
						devs={pluginDevs}
						named={isGroup || pluginDevs.length > 1}
						onManage={setPluginsOfId}
					/>
				)}
				{page === "memory" && (
					<ChatMemoryPage devs={memoryDevs} chatId={chat.id} />
				)}
				{page === "people" && (
					<ChatPeoplePage
						state={state}
						chat={chat}
						onEditDev={setEditingDevId}
					/>
				)}
			</div>
			{pluginsOf && (
				<DevPluginsDialog
					key={pluginsOf.id}
					dev={pluginsOf}
					onOpenChange={(open) => {
						if (!open) setPluginsOfId(null);
					}}
					onSave={(patch) => saveDev(pluginsOf.id, patch)}
				/>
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
