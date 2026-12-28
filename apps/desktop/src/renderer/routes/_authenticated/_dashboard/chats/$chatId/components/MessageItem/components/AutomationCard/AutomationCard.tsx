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

/** What a Dev did to one of its triggers: its name and what it listens to, as they were then. */
export function AutomationCard({ change, onOpen }: AutomationCardProps) {
	const { t } = useLingui();
	const { name, action, triggers, labels } = change;
	const actionLine: Record<AutomationAction, string> = {
		created: t({ message: `Added the trigger “${name}”` }),
		changed: t({ message: `Changed the trigger “${name}”` }),
		paused: t({ message: `Paused the trigger “${name}”` }),
		resumed: t({ message: `Resumed the trigger “${name}”` }),
		deleted: t({ message: `Removed the trigger “${name}”` }),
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
			<span className="flex min-w-0 items-start gap-1.5 text-sm">
				<Icon
					className="mt-1 size-3.5 shrink-0 text-muted-foreground"
					aria-hidden="true"
				/>
				<span className="line-clamp-2 min-w-0 break-words font-medium leading-6">
					{actionLine[action]}
				</span>
			</span>
			<span className="flex min-w-0 max-w-full flex-col gap-0.5">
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
