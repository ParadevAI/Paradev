import { Trans } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import {
	ArrowRight,
	CircleCheck,
	ExternalLink,
	Loader2,
	ShieldCheck,
} from "lucide-react";
import { PluginIcon } from "renderer/components/PluginIcon";
import { ActionLabel } from "./components/ActionLabel";
import { Explanation } from "./components/Explanation";
import { Headline } from "./components/Headline";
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
	const done = phase === "connected" || phase === "continued";
	const accounts = done ? [] : request.accounts;
	const account = request.connectorLabel;
	const missing = request.reason === "missing_permission" ? request : null;
	const scopes = done ? [] : (missing?.scopes ?? []);
	const refused = missing?.refused ?? false;

	return (
		<section
			aria-label={displayName}
			className={cn(
				"flex flex-col gap-3 rounded-xl border p-3.5 transition-colors",
				done
					? "border-border/60 bg-muted/20"
					: "border-primary/25 bg-gradient-to-br from-primary/[0.07] via-transparent to-transparent",
			)}
		>
			<div className="flex min-w-0 items-start gap-3">
				<div className="relative shrink-0">
					<PluginIcon
						className="size-10 rounded-xl"
						pluginName={request.plugin}
					/>
					{done && (
						<CircleCheck className="-bottom-1 -right-1 absolute size-4 rounded-full bg-background text-success" />
					)}
				</div>
				<div className="flex min-w-0 flex-1 flex-col gap-0.5">
					<div className="flex min-w-0 items-center gap-2">
						<h3 className="min-w-0 truncate font-medium text-sm">
							<Headline
								displayName={displayName}
								phase={phase}
								request={request}
							/>
						</h3>
						{!done &&
							(request.reason === "expired" ||
								request.reason === "rejected" ||
								missing) && (
								<Badge className="shrink-0" variant="outline">
									{request.reason === "expired" && <Trans>Expired</Trans>}
									{request.reason === "rejected" && (
										<Trans>Sign-in rejected</Trans>
									)}
									{missing && <Trans>Missing permission</Trans>}
								</Badge>
							)}
						{phase === "continued" && (
							<Badge className="ml-auto shrink-0" variant="secondary">
								<Trans>Continued</Trans>
							</Badge>
						)}
					</div>
					<p
						aria-live="polite"
						className="break-words text-muted-foreground text-sm"
					>
						<Explanation
							displayName={displayName}
							phase={phase}
							request={request}
							step={step}
						/>
					</p>
				</div>
			</div>

			{accounts.length > 0 && (
				<ul className="flex flex-col gap-1 rounded-lg bg-background/60 px-3 py-2 text-[13px]">
					{accounts.map((account) => (
						<li className="flex min-w-0 items-center gap-2" key={account.label}>
							<span className="size-1.5 shrink-0 rounded-full bg-warning" />
							<span className="min-w-0 truncate">{account.label}</span>
						</li>
					))}
				</ul>
			)}

			{scopes.length > 0 && (
				<div className="flex flex-wrap items-center gap-1.5 text-muted-foreground text-xs">
					<span>
						<Trans>Missing permissions:</Trans>
					</span>
					{scopes.map((scope) => (
						<code
							className="min-w-0 break-all rounded bg-muted px-1.5 py-0.5 font-mono text-foreground"
							key={scope}
						>
							{scope}
						</code>
					))}
				</div>
			)}

			{phase !== "continued" && (
				<div className="flex flex-wrap items-center justify-between gap-2">
					<span className="flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs">
						<ShieldCheck className="size-3.5 shrink-0" />
						<span className="min-w-0">
							{request.connector ? (
								<Trans>Disconnect it any time in Plugins.</Trans>
							) : (
								<Trans>Remove it any time in Plugins.</Trans>
							)}
						</span>
					</span>
					<div className="ml-auto flex flex-wrap items-center justify-end gap-2">
						{!done && onOpenSettings && (
							<Button
								onClick={onOpenSettings}
								size="sm"
								variant={refused ? "default" : "ghost"}
							>
								<Trans>Plugin settings</Trans>
							</Button>
						)}
						{phase === "needed" && (
							<Button
								onClick={onConnect}
								size="sm"
								variant={refused ? "outline" : "default"}
							>
								<ActionLabel
									account={account}
									displayName={displayName}
									request={request}
									step={step}
								/>
								{step === "connect" && (
									<ExternalLink className="ml-1.5 size-3.5" />
								)}
							</Button>
						)}
						{phase === "waiting" && (
							<>
								{step === "connect" && (
									<Button onClick={onConnect} size="sm" variant="ghost">
										<Trans>Open again</Trans>
									</Button>
								)}
								<Button disabled size="sm" variant="outline">
									<SpinningIcon className="size-3.5" icon={Loader2} />
									<span className="ml-1.5">
										{step === "connect" && <Trans>Waiting for {account}</Trans>}
										{step === "install" && <Trans>Installing</Trans>}
										{step === "turn_on" && <Trans>Turning on</Trans>}
									</span>
								</Button>
							</>
						)}
						{phase === "connected" && canContinue && (
							<Button onClick={onContinue} size="sm">
								<Trans>Continue</Trans>
								<ArrowRight className="ml-1.5 size-3.5" />
							</Button>
						)}
					</div>
				</div>
			)}
		</section>
	);
}
