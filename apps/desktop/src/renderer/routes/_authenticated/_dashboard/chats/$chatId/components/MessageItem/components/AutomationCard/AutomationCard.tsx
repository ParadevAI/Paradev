import { useLingui } from "@lingui/react/macro";
import type { AutomationAction, AutomationChange } from "@superset/chats-core";
import { cn } from "@superset/ui/utils";
import type { IconType } from "react-icons";
import { LuPause, LuPencil, LuPlay, LuTrash2, LuZap } from "react-icons/lu";
import { TriggerLine } from "../../../TriggerLine";
import { THREAD_CARD } from "../../constants";

const ACTION_ICON: Record<AutomationAction, IconType> = {
	created: LuZap,
	changed: LuPencil,
	paused: LuPause,
	resumed: LuPlay,
	deleted: LuTrash2,
};

interface AutomationCardProps {
	change: AutomationChange;
	/** Opens the chat's Triggers page. */
	onOpen: () => void;
}

/** What a Dev did to one of its automations: its name and what starts it, as they were then. */
export function AutomationCard({ change, onOpen }: AutomationCardProps) {
	const { t } = useLingui();
	const { name, action, triggers, labels } = change;
	const actionLine: Record<AutomationAction, string> = {
		created: t({ message: "Made an automation" }),
		changed: t({ message: "Changed an automation" }),
		paused: t({ message: "Paused an automation" }),
		resumed: t({ message: "Resumed an automation" }),
		deleted: t({ message: "Deleted an automation" }),
	};
	const Icon = ACTION_ICON[action];
	return (
		<button
			type="button"
			onClick={onOpen}
			className={cn(
				THREAD_CARD,
				"flex w-80 max-w-full flex-col gap-1.5 rounded-[18px] px-3.5 py-2.5 text-left",
			)}
		>
			<span className="flex items-center gap-1.5 text-muted-foreground text-xs">
				<Icon className="size-3.5 shrink-0" aria-hidden="true" />
				{actionLine[action]}
			</span>
			<span className="flex min-w-0 max-w-full flex-col gap-0.5">
				<span
					className={cn(
						"truncate font-medium text-sm leading-6",
						action === "deleted" &&
							"text-muted-foreground line-through decoration-1",
					)}
				>
					{name}
				</span>
				{triggers.map((trigger, index) => (
					<TriggerLine
						// biome-ignore lint/suspicious/noArrayIndexKey: the card is a fixed record, its triggers never move
						key={index}
						trigger={trigger}
						labels={labels}
					/>
				))}
			</span>
		</button>
	);
}
