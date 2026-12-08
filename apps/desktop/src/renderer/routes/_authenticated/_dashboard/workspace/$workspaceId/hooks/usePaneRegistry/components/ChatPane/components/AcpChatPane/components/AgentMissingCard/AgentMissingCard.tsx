import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@superset/ui/collapsible";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { useState } from "react";
import { LuChevronDown } from "react-icons/lu";
import { AgentIcon } from "renderer/components/AgentIcon";
import {
	CODING_AGENT_NAMES,
	type CodingAgentId,
	CodingAgentSetup,
} from "renderer/routes/_authenticated/components/CodingAgentSetup";

interface AgentMissingCardProps {
	agent: CodingAgentId;
	/** The raw error, kept behind Details. */
	detail?: string | undefined;
	/** Installed elsewhere, from Settings say, while this chat waited. */
	installed?: boolean;
	/** An install of this agent is running, maybe started on another screen. */
	installRunning?: boolean;
	/** Installed, but older than chat needs. */
	outdated?: { version: string; minVersion: string; ownInstall: boolean };
	otherAgents: Array<{ presetId: string; label: string }>;
	onUseAgent: (presetId: string) => void;
	onRetry: () => void;
}

/** Shown above the composer of a chat that stopped because its agent isn't installed. */
export function AgentMissingCard({
	agent,
	detail,
	installed = false,
	installRunning = false,
	outdated,
	otherAgents,
	onUseAgent,
	onRetry,
}: AgentMissingCardProps) {
	const name = CODING_AGENT_NAMES[agent];
	const [picked, setPhase] = useState<
		"missing" | "installing" | "installed" | null
	>(null);
	const phase =
		picked ??
		(installRunning ? "installing" : installed ? "installed" : "missing");
	const version = outdated?.version;
	const minVersion = outdated?.minVersion;

	const showDetail = !!detail && phase === "missing";

	return (
		<div className="flex w-full justify-center px-4 pt-2 pb-4">
			<Collapsible className="flex w-full max-w-md flex-col gap-4 rounded-xl border bg-muted/30 p-4">
				<div className="flex flex-col gap-1.5">
					<div className="flex items-center gap-2">
						<AgentIcon presetId={agent} className="size-4 shrink-0" />
						<p className="font-medium text-foreground text-sm">
							{phase === "installed" ? (
								<Trans>{name} is installed</Trans>
							) : outdated ? (
								<Trans>
									{name} {version} is too old for chat
								</Trans>
							) : (
								<Trans>{name} isn't installed yet</Trans>
							)}
						</p>
					</div>
					<p className="text-pretty text-muted-foreground text-xs leading-relaxed">
						{phase === "installed" ? (
							<Trans>Try again to start this chat.</Trans>
						) : outdated?.ownInstall ? (
							<Trans>
								Chat needs {minVersion} or newer. Update your {name}, then click
								Try again.
							</Trans>
						) : outdated ? (
							<Trans>
								Chat needs {minVersion} or newer. Paradev can update it for you.
							</Trans>
						) : (
							<Trans>
								This chat needs {name}. Paradev can install it for you. It takes
								about a minute, and nothing else on your Mac changes.
							</Trans>
						)}
					</p>
				</div>
				{phase === "installing" ? (
					<CodingAgentSetup
						agent={agent}
						step="install"
						onInstalled={() => setPhase("installed")}
						onSignedIn={() => {}}
						onCancel={() => setPhase("missing")}
					/>
				) : (
					<div className="flex flex-wrap items-center gap-2">
						{phase === "missing" && !outdated?.ownInstall ? (
							<Button size="sm" onClick={() => setPhase("installing")}>
								{outdated ? <Trans>Update</Trans> : <Trans>Install</Trans>}
							</Button>
						) : (
							<Button size="sm" onClick={onRetry}>
								<Trans>Try again</Trans>
							</Button>
						)}
						{phase === "missing" && otherAgents.length > 0 && (
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button size="sm" variant="ghost">
										<Trans>Use another agent</Trans>
										<LuChevronDown className="size-3" />
									</Button>
								</DropdownMenuTrigger>
								<DropdownMenuContent align="start">
									{otherAgents.map((other) => (
										<DropdownMenuItem
											key={other.presetId}
											onSelect={() => onUseAgent(other.presetId)}
										>
											<AgentIcon
												presetId={other.presetId}
												className="size-3.5"
											/>
											{other.label}
										</DropdownMenuItem>
									))}
								</DropdownMenuContent>
							</DropdownMenu>
						)}
						{showDetail && (
							<CollapsibleTrigger asChild>
								<Button
									size="sm"
									variant="ghost"
									className="group ml-auto text-muted-foreground"
								>
									<Trans>Details</Trans>
									<LuChevronDown className="size-3 group-data-[state=open]:rotate-180" />
								</Button>
							</CollapsibleTrigger>
						)}
					</div>
				)}
				{showDetail && (
					<CollapsibleContent>
						<p className="select-text whitespace-pre-wrap break-words rounded-md border bg-background/60 px-3 py-2.5 font-mono text-[11px] text-muted-foreground leading-relaxed">
							{detail}
						</p>
					</CollapsibleContent>
				)}
			</Collapsible>
		</div>
	);
}
