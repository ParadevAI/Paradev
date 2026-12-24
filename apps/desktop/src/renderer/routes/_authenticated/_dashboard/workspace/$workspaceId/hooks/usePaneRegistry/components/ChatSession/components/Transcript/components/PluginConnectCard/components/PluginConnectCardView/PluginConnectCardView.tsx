import { Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { Loader2, Settings } from "lucide-react";
import { PluginIcon } from "renderer/components/PluginIcon";
import { ActionLabel } from "./components/ActionLabel";
import { Explanation } from "./components/Explanation";
import type {
	PluginCardRequest,
	PluginConnectPhase,
	PluginConnectStep,
} from "./types";

export interface PluginConnectCardViewProps {
	request: PluginCardRequest;
	displayName: string;
	phase: PluginConnectPhase;
	step: PluginConnectStep;
	canContinue: boolean;
	onConnect: () => void;
	onContinue: () => void;
	/** Absent where the plugin has no page to open. */
	onOpenSettings?: (() => void) | undefined;
}

export function PluginConnectCardView({
	request,
	displayName,
	phase,
	step,
	canContinue,
	onConnect,
	onContinue,
	onOpenSettings,
}: PluginConnectCardViewProps) {
	const { t } = useLingui();
	const service = request.connectorLabel;
	const done = phase === "connected" || phase === "continued";
	const signingIn = phase === "waiting" && step === "connect";
	const refused = request.reason === "missing_permission" && request.refused;
	const settingsLabel = t({ message: "Plugin settings" });

	return (
		<section
			aria-label={displayName}
			className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-card p-4 shadow-xs"
		>
			<div className="flex min-w-0 flex-wrap items-start gap-2.5">
				<PluginIcon
					className="size-11 shrink-0 rounded-xl"
					pluginName={request.plugin}
				/>
				<div className="flex min-h-11 min-w-0 flex-1 basis-32 flex-col justify-center">
					<h3 className="truncate font-medium text-sm">{displayName}</h3>
					<p
						aria-live="polite"
						className="text-muted-foreground text-sm [overflow-wrap:anywhere]"
					>
						<Explanation done={done} request={request} />
					</p>
				</div>
				<div className="ml-auto flex shrink-0 items-center gap-1 self-stretch empty:hidden">
					{phase === "needed" && onOpenSettings && (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									aria-label={settingsLabel}
									className="text-muted-foreground"
									onClick={onOpenSettings}
									size="icon-sm"
									variant="ghost"
								>
									<Settings />
								</Button>
							</TooltipTrigger>
							<TooltipContent>{settingsLabel}</TooltipContent>
						</Tooltip>
					)}
					{phase === "needed" && (
						<Button
							onClick={onConnect}
							size="sm"
							variant={refused ? "secondary" : "default"}
						>
							<ActionLabel request={request} step={step} />
						</Button>
					)}
					{phase === "waiting" && !signingIn && (
						<Button disabled size="sm">
							<SpinningIcon icon={Loader2} />
							{step === "install" ? (
								<Trans>Installing</Trans>
							) : (
								<Trans>Turning on</Trans>
							)}
						</Button>
					)}
					{phase === "connected" && canContinue && (
						<Button onClick={onContinue} size="sm">
							<Trans>Continue</Trans>
						</Button>
					)}
				</div>
			</div>
			{signingIn && (
				<div className="flex min-w-0 items-center gap-2 text-sm">
					<SpinningIcon
						className="size-4 shrink-0 text-muted-foreground"
						icon={Loader2}
					/>
					<output className="min-w-0 flex-1">
						<Trans>Waiting for {service} sign-in…</Trans>
					</output>
					<Button onClick={onConnect} size="sm" variant="secondary">
						<Trans>Reopen</Trans>
					</Button>
				</div>
			)}
		</section>
	);
}
