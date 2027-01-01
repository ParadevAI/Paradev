import { Trans, useLingui } from "@lingui/react/macro";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { useState } from "react";
import type { ArchivedWorkspaceRetentionHours } from "renderer/hooks/host-service/useArchivedWorkspaceRetention";

interface ArchivedWorkspaceRetentionSelectProps {
	value: number | null;
	selectedHostName: string;
	hasPreviousDefaults?: boolean;
	/** False for a host that only knows 1 minute, 3 days and 7 days. */
	supportsHours: boolean;
	disabled: boolean;
	triggerClassName?: string;
	onChange: (hours: ArchivedWorkspaceRetentionHours) => void;
}

export function ArchivedWorkspaceRetentionSelect({
	value,
	selectedHostName,
	hasPreviousDefaults,
	supportsHours,
	disabled,
	triggerClassName,
	onChange,
}: ArchivedWorkspaceRetentionSelectProps) {
	const { t } = useLingui();
	const [open, setOpen] = useState(false);
	return (
		<Select
			open={open}
			onOpenChange={setOpen}
			value={value === null || hasPreviousDefaults ? "" : String(value)}
			disabled={disabled}
			onValueChange={(next) =>
				onChange(Number(next) as ArchivedWorkspaceRetentionHours)
			}
		>
			<Tooltip delayDuration={350}>
				<TooltipTrigger asChild>
					<SelectTrigger
						className={cn("w-[180px]", triggerClassName)}
						aria-label={t({ message: "Automatically delete my archives" })}
					>
						<SelectValue
							placeholder={
								hasPreviousDefaults ? <Trans>After 1 day</Trans> : undefined
							}
						/>
					</SelectTrigger>
				</TooltipTrigger>
				{!open && (
					<TooltipContent>
						<Trans>
							Applies to your existing and future archives on {selectedHostName}
							. Time starts when you archive a workspace.
						</Trans>
					</TooltipContent>
				)}
			</Tooltip>
			<SelectContent>
				<SelectItem value="0">
					<Trans>After 1 minute</Trans>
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
