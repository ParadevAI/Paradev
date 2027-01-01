import { useLingui } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import { useFormat } from "@superset/i18n/react";
import { LuZap } from "react-icons/lu";
import {
	describeTrigger,
	triggerProvider,
} from "../../../../../../utils/describeTrigger";
import type { ChatTrigger } from "../../../../types";
import { TriggerMenu } from "../../../TriggerMenu";
import { TriggerRowButton } from "../TriggerRowButton";

interface TriggerRowProps {
	trigger: ChatTrigger;
	dev: Dev | undefined;
	onOpen: () => void;
	onChanged: () => void;
}

export function TriggerRow({
	trigger,
	dev,
	onOpen,
	onChanged,
}: TriggerRowProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const { title, enabled, source, more, labels, canChange } = trigger;
	const count = formatNumber(trigger.today);
	return (
		<li
			aria-label={title}
			className="group flex items-center rounded-lg pr-1 hover:bg-fill-hover"
		>
			<TriggerRowButton
				icon={(source && triggerProvider(source.kind)?.icon) ?? LuZap}
				title={title}
				facts={[
					enabled && t({ message: `${count} today` }),
					more > 0 && t({ message: `+${more} more` }),
					source && describeTrigger(source, labels),
				]}
				dev={dev}
				isMuted={!enabled}
				onOpen={onOpen}
			/>
			{canChange && (
				<TriggerMenu
					trigger={trigger}
					onSettled={onChanged}
					className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100"
				/>
			)}
		</li>
	);
}
