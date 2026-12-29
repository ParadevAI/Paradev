import { Plural, Trans } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import {
	LuBrain,
	LuPencil,
	LuPlug,
	LuSquareCheck,
	LuUsers,
	LuZap,
} from "react-icons/lu";
import { CloudSection } from "renderer/routes/_authenticated/_dashboard/components/CloudSection";
import type { ChatTool } from "../../types";
import { ToolButton } from "./components/ToolButton";

interface ChatToolsProps {
	/** Tasks not done yet. */
	openTasks: number;
	/** Triggers that are on; null until they load. */
	activeTriggers: number | null;
	/** Plugins in use; null when the viewer may not see them. */
	plugins: number | null;
	onPick: (tool: ChatTool) => void;
	/** The Dev of a direct chat; undefined for a group. */
	dev: Dev | undefined;
	/** Opens the settings of the Dev or the group; absent when the viewer may not change them. */
	onEdit?: () => void;
}

/** What the New Tab beside a chat can become. */
export function ChatTools({
	openTasks,
	activeTriggers,
	plugins,
	onPick,
	dev,
	onEdit,
}: ChatToolsProps) {
	return (
		<div className="mx-auto w-full max-w-[640px] p-4">
			<CloudSection title={<Trans>Tools</Trans>}>
				<div className="grid grid-cols-[repeat(auto-fill,minmax(min(220px,100%),1fr))] gap-2 px-1">
					<ToolButton
						icon={LuSquareCheck}
						label={<Trans>Tasks</Trans>}
						detail={
							openTasks > 0 && (
								<Plural value={openTasks} one="# open" other="# open" />
							)
						}
						onClick={() => onPick("tasks")}
					/>
					<ToolButton
						icon={LuZap}
						label={<Trans>Triggers</Trans>}
						detail={
							!!activeTriggers && (
								<Plural
									value={activeTriggers}
									one="# active"
									other="# active"
								/>
							)
						}
						onClick={() => onPick("triggers")}
					/>
					<ToolButton
						icon={LuPlug}
						label={<Trans>Plugins</Trans>}
						detail={
							!!plugins && (
								<Plural value={plugins} one="# in use" other="# in use" />
							)
						}
						onClick={() => onPick("plugins")}
					/>
					<ToolButton
						icon={LuBrain}
						label={<Trans>Memory</Trans>}
						onClick={() => onPick("memory")}
					/>
					<ToolButton
						icon={LuUsers}
						label={<Trans>People</Trans>}
						onClick={() => onPick("people")}
					/>
					{onEdit && (
						<ToolButton
							icon={LuPencil}
							label={
								dev ? <Trans>Edit {dev.name}</Trans> : <Trans>Edit group</Trans>
							}
							onClick={onEdit}
						/>
					)}
				</div>
			</CloudSection>
		</div>
	);
}
