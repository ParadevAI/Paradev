import { Trans } from "@lingui/react/macro";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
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
import { Explanation } from "./components/Explanation";
import { Headline } from "./components/Headline";
import type { PluginConnectPhase } from "./types";

export interface PluginConnectCardViewProps {
	request: PluginConnectRequest;
	displayName: string;
	phase: PluginConnectPhase;
	canContinue: boolean;
	onConnect: () => void;
	onContinue: () => void;
}

export function PluginConnectCardView({
	request,
	displayName,
	phase,
	canContinue,
	onConnect,
	onContinue,
}: PluginConnectCardViewProps) {
	const done = phase === "connected" || phase === "continued";
	const accounts = done ? [] : request.accounts;
	const account = request.connectorLabel;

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
						{!done && request.reason !== "not_connected" && (
							<Badge className="shrink-0" variant="outline">
								{request.reason === "expired" ? (
									<Trans>Expired</Trans>
								) : (
									<Trans>Sign-in rejected</Trans>
								)}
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

			{phase !== "continued" && (
				<div className="flex flex-wrap items-center justify-between gap-2">
					<span className="flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs">
						<ShieldCheck className="size-3.5 shrink-0" />
						<span className="min-w-0">
							<Trans>Disconnect it any time in Plugins.</Trans>
						</span>
					</span>
					<div className="ml-auto flex items-center gap-2">
						{phase === "needed" && (
							<Button onClick={onConnect} size="sm">
								{request.reason === "not_connected" ? (
									<Trans>Connect {account}</Trans>
								) : (
									<Trans>Reconnect {account}</Trans>
								)}
								<ExternalLink className="ml-1.5 size-3.5" />
							</Button>
						)}
						{phase === "waiting" && (
							<>
								<Button onClick={onConnect} size="sm" variant="ghost">
									<Trans>Open again</Trans>
								</Button>
								<Button disabled size="sm" variant="outline">
									<SpinningIcon className="size-3.5" icon={Loader2} />
									<span className="ml-1.5">
										<Trans>Waiting for {account}</Trans>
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
