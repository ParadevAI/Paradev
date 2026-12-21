import { Trans, useLingui } from "@lingui/react/macro";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import type { ArchivedWorkspaceRetentionHours } from "renderer/hooks/host-service/useArchivedWorkspaceRetention";

interface ArchivedWorkspaceRetentionSelectProps {
	value: number | null;
	hasPreviousDefaults?: boolean;
	/** False for a host that only knows Immediately, 3 days and 7 days. */
	supportsHours: boolean;
	disabled: boolean;
	onChange: (hours: ArchivedWorkspaceRetentionHours) => void;
}

export function ArchivedWorkspaceRetentionSelect({
	value,
	hasPreviousDefaults,
	supportsHours,
	disabled,
	onChange,
}: ArchivedWorkspaceRetentionSelectProps) {
	const { t } = useLingui();
	return (
		<Select
			value={value === null || hasPreviousDefaults ? "" : String(value)}
			disabled={disabled}
			onValueChange={(next) =>
				onChange(Number(next) as ArchivedWorkspaceRetentionHours)
			}
		>
			<SelectTrigger
				className="w-[180px]"
				aria-label={t({ message: "Delete archived workspaces" })}
			>
				<SelectValue
					placeholder={
						hasPreviousDefaults ? <Trans>After 1 day</Trans> : undefined
					}
				/>
			</SelectTrigger>
			<SelectContent>
				<SelectItem value="0">
					<Trans context="Delete archived workspaces">Immediately</Trans>
				</SelectItem>
				{supportsHours && (
					<SelectItem value="1">
						<Trans>After 1 hour</Trans>
					</SelectItem>
				)}
				{supportsHours && (
					<SelectItem value="24">
						<Trans>After 1 day</Trans>
					</SelectItem>
				)}
				<SelectItem value="72">
					<Trans>After 3 days</Trans>
				</SelectItem>
				<SelectItem value="168">
					<Trans>After 7 days</Trans>
				</SelectItem>
			</SelectContent>
		</Select>
	);
}
