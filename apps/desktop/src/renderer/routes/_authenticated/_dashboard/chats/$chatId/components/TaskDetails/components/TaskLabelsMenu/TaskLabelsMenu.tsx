import { Trans } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { cn } from "@superset/ui/utils";
import { LuTag } from "react-icons/lu";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { PANEL_CHIP_BUTTON } from "renderer/routes/_authenticated/_dashboard/chats/constants";
import { CloudWorkspaceLabelDot } from "renderer/routes/_authenticated/_dashboard/components/CloudWorkspaceLabelDot";
import { LabelCommand } from "renderer/routes/_authenticated/_dashboard/components/LabelCommand";
import { useTaskLabelMutations } from "renderer/routes/_authenticated/_dashboard/hooks/useTaskLabelMutations";

const NAMES_SHOWN = 2;

interface TaskLabelsMenuProps {
	taskId: string;
}

export function TaskLabelsMenu({ taskId }: TaskLabelsMenuProps) {
	const { formatNumber } = useFormat();
	const organizationId = useActiveOrganizationId();
	const { data: labels = [] } = cloudTrpc.taskRecord.labels.useQuery({
		taskId,
	});
	const { data: knownLabels = [] } = cloudTrpc.taskLabel.list.useQuery(
		{ organizationId: organizationId ?? "" },
		{ enabled: Boolean(organizationId) },
	);
	const { addLabel, removeLabel } = useTaskLabelMutations(taskId);
	const more = labels.length - NAMES_SHOWN;
	return (
		<Popover>
			<PopoverTrigger asChild>
				<button
					type="button"
					className={cn(
						PANEL_CHIP_BUTTON,
						labels.length === 0 && "text-muted-foreground",
					)}
				>
					{labels.length === 0 ? (
						<>
							<LuTag className="size-3.5 shrink-0" />
							<Trans>Labels</Trans>
						</>
					) : (
						labels.slice(0, NAMES_SHOWN).map((label) => (
							<span
								key={label.id}
								className="flex min-w-0 items-center gap-1.5"
							>
								<CloudWorkspaceLabelDot color={label.color} />
								<span className="truncate">{label.name}</span>
							</span>
						))
					)}
					{more > 0 && (
						<span className="text-muted-foreground">+{formatNumber(more)}</span>
					)}
				</button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-64 p-0">
				<LabelCommand
					labels={labels}
					knownLabels={knownLabels}
					onAdd={(name) => addLabel.mutate({ taskId, name })}
					onRemove={removeLabel}
				/>
			</PopoverContent>
		</Popover>
	);
}
