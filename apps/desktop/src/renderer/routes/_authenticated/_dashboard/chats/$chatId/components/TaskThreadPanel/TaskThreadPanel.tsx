import { Trans, useLingui } from "@lingui/react/macro";
import type { ComponentProps } from "react";
import { LuMaximize2 } from "react-icons/lu";
import { SidePanelHeader } from "../SidePanelHeader";
import { TaskConversation } from "../TaskConversation";
import { TaskMenu } from "../TaskMenu";

interface TaskThreadPanelProps
	extends Omit<
		ComponentProps<typeof TaskConversation>,
		"autoFocus" | "takesFocusKey"
	> {
	/** Moves the task to its own tab. */
	onExpand: () => void;
	/** Returns to the chat's Tasks in the side panel. */
	onBack: () => void;
	onClose: () => void;
}

/** A task and its thread beside the chat's conversation. */
export function TaskThreadPanel({
	onExpand,
	onBack,
	onClose,
	...conversation
}: TaskThreadPanelProps) {
	const { t } = useLingui();
	const { state, task, chats } = conversation;
	const openInTab = t({ message: "Open in a tab" });
	return (
		<aside aria-label={task.title} className="flex h-full flex-col">
			<SidePanelHeader
				parent={<Trans>Tasks</Trans>}
				title={task.title}
				onParent={onBack}
				onClose={onClose}
			>
				<button
					type="button"
					aria-label={openInTab}
					title={openInTab}
					onClick={onExpand}
					className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-hover hover:text-foreground"
				>
					<LuMaximize2 className="size-3.5" />
				</button>
				<TaskMenu
					state={state}
					task={task}
					taskActions={chats.taskActions}
					onDelete={onBack}
				/>
			</SidePanelHeader>
			<TaskConversation
				{...conversation}
				autoFocus={false}
				takesFocusKey={false}
			/>
		</aside>
	);
}
