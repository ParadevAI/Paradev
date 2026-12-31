import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { AutomationRunErrorCode } from "@superset/db/enums";
import { i18n } from "@superset/i18n";
import { Button } from "@superset/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { Link } from "@tanstack/react-router";
import { runErrorHelp } from "renderer/routes/_authenticated/_dashboard/automations/utils/runErrorHelp";

const RUN_ERROR_REASONS: Record<AutomationRunErrorCode, MessageDescriptor> = {
	host_offline: msg({ message: "Device offline" }),
	host_timeout: msg({ message: "Device timeout" }),
	agent_not_found: msg({ message: "Agent unavailable" }),
	workspace_not_found: msg({ message: "Workspace not found" }),
	cloud_not_ready: msg({ message: "Cloud not ready" }),
	cloud_access_denied: msg({ message: "Access denied" }),
	cloud_environment_unusable: msg({ message: "Environment unavailable" }),
	cloud_usage_limit_reached: msg({ message: "Billing restriction" }),
	no_instructions: msg({ message: "No instructions" }),
};

const FIXED_IN_AUTOMATION_SETTINGS = new Set<string>([
	"agent_not_found",
	"workspace_not_found",
	"cloud_environment_unusable",
	"no_instructions",
] satisfies AutomationRunErrorCode[]);

interface RunErrorPopoverProps {
	automationId: string;
	error: string;
	errorCode: AutomationRunErrorCode | null;
}

export function RunErrorPopover({
	automationId,
	error,
	errorCode,
}: RunErrorPopoverProps) {
	const help = runErrorHelp(errorCode);
	const reason = errorCode && RUN_ERROR_REASONS[errorCode];
	const summary = help ? i18n._(help) : error;

	return (
		<Popover>
			<PopoverTrigger asChild>
				<button
					type="button"
					className="min-w-0 flex-1 cursor-pointer truncate text-left text-[11px] text-muted-foreground hover:text-foreground hover:underline"
				>
					{reason ? i18n._(reason) : <Trans>Details</Trans>}
				</button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className="max-h-(--radix-popover-content-available-height) w-96 space-y-3 overflow-y-auto text-xs"
			>
				<p className="select-text cursor-text whitespace-pre-wrap break-words">
					{summary}
				</p>
				{help && (
					<p className="select-text cursor-text whitespace-pre-wrap break-words text-muted-foreground">
						{error}
					</p>
				)}
				{errorCode === "cloud_usage_limit_reached" && (
					<Button asChild size="sm" variant="outline">
						<Link to="/settings/billing">
							<Trans>Open billing</Trans>
						</Link>
					</Button>
				)}
				{errorCode && FIXED_IN_AUTOMATION_SETTINGS.has(errorCode) && (
					<Button asChild size="sm" variant="outline">
						<Link to="/automations/$automationId" params={{ automationId }}>
							<Trans>Open automation</Trans>
						</Link>
					</Button>
				)}
			</PopoverContent>
		</Popover>
	);
}
