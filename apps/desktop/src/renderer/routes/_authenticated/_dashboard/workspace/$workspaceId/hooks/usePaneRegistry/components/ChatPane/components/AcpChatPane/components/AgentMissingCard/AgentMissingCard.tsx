import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
} from "@superset/ui/dropdown-menu";
import { useState } from "react";
import { AgentIcon } from "renderer/components/AgentIcon";
import {
	CODING_AGENT_NAMES,
	type CodingAgentId,
	CodingAgentSetup,
} from "renderer/routes/_authenticated/components/CodingAgentSetup";
import { ActionCard } from "../../../../../ActionCard";
import { ActionCardDetails } from "../../../../../ActionCardDetails";
import { ActionCardMenu } from "../../../../../ActionCardMenu";

interface AgentMissingCardProps {
	agent: CodingAgentId;
	/** The raw error, kept behind Show details. */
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
	const [detailOpen, setDetailOpen] = useState(false);
	const phase =
		picked ??
		(installRunning ? "installing" : installed ? "installed" : "missing");
	const version = outdated?.version;
	const minVersion = outdated?.minVersion;

	const missing = phase === "missing";
	const canSwitch = missing && otherAgents.length > 0;

	return (
		<div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-4">
			<ActionCard
				aria-label={name}
				icon={<AgentIcon presetId={agent} className="size-6" />}
				title={name}
				description={
					phase === "installed" ? (
						<Trans>Installed</Trans>
					) : outdated?.ownInstall ? (
						<Trans>
							Version {version} is too old. Update it to {minVersion} or newer,
							then try again.
						</Trans>
					) : outdated ? (
						<Trans>
							Version {version} is too old. Chat needs {minVersion} or newer.
						</Trans>
					) : (
						<Trans>Not installed on this computer</Trans>
					)
				}
				actions={
					phase !== "installing" && (
						<>
							{(canSwitch || (missing && detail)) && (
								<ActionCardMenu>
									{canSwitch && (
										<DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
											<Trans>Use another agent</Trans>
										</DropdownMenuLabel>
									)}
									{canSwitch &&
										otherAgents.map((other) => (
											<DropdownMenuItem
												key={other.presetId}
												onSelect={() => onUseAgent(other.presetId)}
											>
												<AgentIcon
													presetId={other.presetId}
													className="size-4"
												/>
												{other.label}
											</DropdownMenuItem>
										))}
									{canSwitch && detail && <DropdownMenuSeparator />}
									{detail && (
										<DropdownMenuItem
											onSelect={() => setDetailOpen((open) => !open)}
										>
											{detailOpen ? (
												<Trans>Hide details</Trans>
											) : (
												<Trans>Show details</Trans>
											)}
										</DropdownMenuItem>
									)}
								</ActionCardMenu>
							)}
							{missing && !outdated?.ownInstall ? (
								<Button size="sm" onClick={() => setPhase("installing")}>
									{outdated ? <Trans>Update</Trans> : <Trans>Install</Trans>}
								</Button>
							) : (
								<Button size="sm" onClick={onRetry}>
									<Trans>Try again</Trans>
								</Button>
							)}
						</>
					)
				}
			>
				{phase === "installing" && (
					<CodingAgentSetup
						agent={agent}
						step="install"
						onInstalled={() => setPhase("installed")}
						onSignedIn={() => {}}
						onCancel={() => setPhase("missing")}
					/>
				)}
				{missing && detail && detailOpen && <ActionCardDetails text={detail} />}
			</ActionCard>
		</div>
	);
}
