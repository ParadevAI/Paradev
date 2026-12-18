import { Trans, useLingui } from "@lingui/react/macro";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import type { ArchivedWorkspaceRetentionDays } from "renderer/hooks/host-service/useArchivedWorkspaceRetention";

interface ArchivedWorkspaceRetentionSelectProps {
	value: ArchivedWorkspaceRetentionDays | null;
	disabled: boolean;
	onChange: (days: ArchivedWorkspaceRetentionDays) => void;
}

export function ArchivedWorkspaceRetentionSelect({
	value,
	disabled,
	onChange,
}: ArchivedWorkspaceRetentionSelectProps) {
	const { t } = useLingui();
	return (
		<Select
			value={value === null ? undefined : String(value)}
			disabled={disabled}
			onValueChange={(next) =>
				onChange(Number(next) as ArchivedWorkspaceRetentionDays)
			}
		>
			<SelectTrigger
				className="w-[180px]"
				aria-label={t({ message: "Delete archived workspaces" })}
			>
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				<SelectItem value="0">
					<Trans context="Delete archived workspaces">Immediately</Trans>
				</SelectItem>
				<SelectItem value="1">
					<Trans>After 1 day</Trans>
				</SelectItem>
				<SelectItem value="3">
					<Trans>After 3 days</Trans>
				</SelectItem>
				<SelectItem value="7">
					<Trans>After 7 days</Trans>
				</SelectItem>
			</SelectContent>
		</Select>
	);
}
