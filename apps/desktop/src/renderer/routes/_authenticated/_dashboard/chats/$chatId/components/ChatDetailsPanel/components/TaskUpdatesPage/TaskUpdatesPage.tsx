import { Trans, useLingui } from "@lingui/react/macro";
import { SidePanelHeader } from "../../../SidePanelHeader";
import { TASK_UPDATES } from "../../constants";
import { TriggerActivity, type TriggerActivityProps } from "../TriggerActivity";

interface TaskUpdatesPageProps extends Omit<TriggerActivityProps, "triggerId"> {
	onBack: () => void;
	onClose: () => void;
}

export function TaskUpdatesPage({
	onBack,
	onClose,
	...activity
}: TaskUpdatesPageProps) {
	const { t } = useLingui();
	return (
		<>
			<SidePanelHeader
				parent={<Trans>Triggers</Trans>}
				title={t({ message: "Task updates" })}
				onParent={onBack}
				onClose={onClose}
			/>
			<div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-6">
				<h2 className="font-semibold text-xl tracking-[-0.01em]">
					<Trans>Task updates</Trans>
				</h2>
				<p className="mt-1 mb-8 text-muted-foreground text-sm">
					<Trans>Comments on tasks</Trans>
				</p>
				<TriggerActivity {...activity} triggerId={TASK_UPDATES} />
			</div>
		</>
	);
}
