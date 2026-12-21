import { Trans } from "@lingui/react/macro";
import type { AutomationRunErrorCode } from "@superset/db/enums";
import { i18n } from "@superset/i18n";
import { recordingMaskProps } from "@superset/shared/posthog-privacy";
import { Button } from "@superset/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { Link } from "@tanstack/react-router";
import { runErrorHelp } from "renderer/routes/_authenticated/_dashboard/automations/utils/runErrorHelp";

const FIXED_IN_AUTOMATION_SETTINGS = new Set<string>([
	"agent_not_found",
	"workspace_not_found",
	"cloud_environment_unusable",
	"no_instructions",
] satisfies AutomationRunErrorCode[]);

interface RunErrorPopoverProps {
	automationId: string;
	error: string;
	errorCode: string | null | undefined;
}

export function RunErrorPopover({
	automationId,
	error,
	errorCode,
}: RunErrorPopoverProps) {
	const help = runErrorHelp(errorCode);
	const summary = help ? i18n._(help) : error;

	return (
		<Popover>
			<PopoverTrigger asChild>
				<button
					type="button"
					className="block w-full cursor-pointer truncate text-left text-[11px] text-muted-foreground hover:text-foreground hover:underline"
				>
					{summary}
				</button>
			</PopoverTrigger>
			<PopoverContent
				{...recordingMaskProps}
				align="start"
				className="w-96 space-y-3 text-xs"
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
