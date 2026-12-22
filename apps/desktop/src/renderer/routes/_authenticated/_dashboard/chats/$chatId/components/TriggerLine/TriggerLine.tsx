import type { AutomationTrigger } from "@superset/chats-core";
import { LuZap } from "react-icons/lu";
import { describeTrigger, triggerProvider } from "../../utils/describeTrigger";

interface TriggerLineProps {
	trigger: AutomationTrigger;
	/** Names of the ids in the trigger. */
	labels: Record<string, string>;
}

/** What starts a Dev's automation, in words beside its provider's icon. */
export function TriggerLine({ trigger, labels }: TriggerLineProps) {
	const Icon = triggerProvider(trigger.kind)?.icon ?? LuZap;
	return (
		<span className="flex min-w-0 items-start gap-1.5 text-muted-foreground text-xs">
			<Icon className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
			<span className="line-clamp-2 min-w-0 break-words">
				{describeTrigger(trigger, labels)}
			</span>
		</span>
	);
}
