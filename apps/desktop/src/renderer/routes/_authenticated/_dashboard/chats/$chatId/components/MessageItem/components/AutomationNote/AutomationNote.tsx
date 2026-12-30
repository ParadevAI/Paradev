import { useLingui } from "@lingui/react/macro";
import type { AutomationAction, AutomationChange } from "@superset/chats-core";
import { cn } from "@superset/ui/utils";
import { LuInfo } from "react-icons/lu";
import { describeTrigger } from "../../../../utils/describeTrigger";

interface AutomationNoteProps {
	messageId: string;
	devName: string;
	change: AutomationChange;
	isHighlighted?: boolean;
	onOpen: () => void;
}

export function AutomationNote({
	messageId,
	devName,
	change,
	isHighlighted = false,
	onOpen,
}: AutomationNoteProps) {
	const { t } = useLingui();
	const { name, action, triggers, labels } = change;
	const said: Record<AutomationAction, string> = {
		created: t({ message: `${devName} added a trigger: ${name}` }),
		changed: t({ message: `${devName} changed a trigger: ${name}` }),
		paused: t({ message: `${devName} paused a trigger: ${name}` }),
		resumed: t({ message: `${devName} resumed a trigger: ${name}` }),
		deleted: t({ message: `${devName} removed a trigger: ${name}` }),
	};
	const listensTo =
		action === "created" || action === "changed"
			? triggers.map((trigger) => describeTrigger(trigger, labels))
			: [];
	return (
		<div
			data-message-id={messageId}
			className="flex justify-center px-8 py-1.5"
		>
			<button
				type="button"
				onClick={onOpen}
				className={cn(
					"flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-center text-muted-foreground text-xs hover:bg-fill-hover",
					isHighlighted && "bg-highlight/50",
				)}
			>
				<LuInfo aria-hidden="true" className="size-3 shrink-0" />
				<span className="min-w-0 break-words">
					{[said[action], ...listensTo].join(" · ")}
				</span>
			</button>
		</div>
	);
}
