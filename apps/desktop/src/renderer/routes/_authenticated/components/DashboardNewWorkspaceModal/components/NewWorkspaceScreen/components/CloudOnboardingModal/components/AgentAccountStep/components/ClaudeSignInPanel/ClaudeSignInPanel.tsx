import { Trans } from "@lingui/react/macro";
import { Spinner } from "@superset/ui/spinner";
import type { ReactNode } from "react";

interface ClaudeSignInPanelProps {
	agentLabel: string;
	/** Runs `claude setup-token`, which opens the browser and prints the token. */
	terminal: ReactNode;
}

export function ClaudeSignInPanel({
	agentLabel,
	terminal,
}: ClaudeSignInPanelProps) {
	return (
		<div className="flex flex-col gap-3 rounded-md border border-border px-4 py-4">
			<div className="flex items-start gap-2.5">
				<Spinner className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
				<div className="space-y-1">
					<p className="text-sm font-medium">
						<Trans>Finish signing in to {agentLabel} in your browser</Trans>
					</p>
					<p className="text-xs text-muted-foreground">
						<Trans>
							If the browser does not open, use the link in the terminal below.
						</Trans>
					</p>
				</div>
			</div>
			<div className="h-[180px] overflow-hidden rounded-md border border-border bg-background p-2">
				{terminal}
			</div>
		</div>
	);
}
