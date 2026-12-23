import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { LuSquareCheck } from "react-icons/lu";
import { TriggerRowButton } from "../TriggerRowButton";

interface TaskUpdatesRowProps {
	/** Comments on the Devs' tasks since midnight. */
	today: number;
	onOpen: () => void;
}

/** The trigger every Dev has: a comment on its task wakes it. It cannot be changed, so it has no menu. */
export function TaskUpdatesRow({ today, onOpen }: TaskUpdatesRowProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const count = formatNumber(today);
	const title = t({ message: "Task updates" });
	return (
		<li
			aria-label={title}
			className="flex items-center rounded-lg hover:bg-fill-hover"
		>
			<TriggerRowButton
				icon={LuSquareCheck}
				title={title}
				details={[
					t({ message: "Comments on tasks" }),
					t({ message: `${count} today` }),
				]}
				onOpen={onOpen}
			/>
		</li>
	);
}
