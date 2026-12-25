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
import { ToolInstallProgress } from "renderer/routes/_authenticated/components/ToolInstallProgress";
import { ActionCard } from "../../../../../ActionCard";
import { ActionCardDetails } from "../../../../../ActionCardDetails";
import { ActionCardMenu } from "../../../../../ActionCardMenu";
import { AgentInstallFailureCard } from "./components/AgentInstallFailureCard";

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
	const [started, setStarted] = useState(false);
	const [detailOpen, setDetailOpen] = useState(false);
	const version = outdated?.version;
	const minVersion = outdated?.minVersion;
	const canSwitch = otherAgents.length > 0;
	const menuItems =
		canSwitch || detail ? (
			<>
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
							<AgentIcon presetId={other.presetId} className="size-4" />
							{other.label}
						</DropdownMenuItem>
					))}
				{canSwitch && detail && <DropdownMenuSeparator />}
				{detail && (
					<DropdownMenuItem onSelect={() => setDetailOpen((open) => !open)}>
						{detailOpen ? (
							<Trans>Hide details</Trans>
						) : (
							<Trans>Show details</Trans>
						)}
					</DropdownMenuItem>
				)}
			</>
		) : null;
	const details = detail && detailOpen && <ActionCardDetails text={detail} />;
	const icon = <AgentIcon presetId={agent} className="size-6" />;
	const finish = () => setStarted(false);
	return (
		<div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-4">
			{started || installRunning ? (
				<CodingAgentSetup
					agent={agent}
					step="install"
					onInstalled={finish}
					onSignedIn={() => {}}
					onCancel={finish}
					renderInstall={(progress) =>
						progress.state.stage === "failed" ? (
							<AgentInstallFailureCard
								{...progress}
								agent={agent}
								reason={progress.state.reason}
								menuItems={menuItems}
							>
								{details}
							</AgentInstallFailureCard>
						) : (
							<ActionCard aria-label={name} icon={icon} title={name}>
								<ToolInstallProgress {...progress} />
							</ActionCard>
						)
					}
				/>
			) : (
				<ActionCard
					aria-label={name}
					icon={icon}
					title={name}
					description={
						installed ? (
							<Trans>Installed</Trans>
						) : outdated?.ownInstall ? (
							<Trans>
								Version {version} is too old. Update it to {minVersion} or
								newer, then try again.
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
						<>
							{!installed && menuItems && (
								<ActionCardMenu>{menuItems}</ActionCardMenu>
							)}
							{!installed && !outdated?.ownInstall ? (
								<Button
									size="sm"
									onClick={() => {
										setDetailOpen(false);
										setStarted(true);
									}}
								>
									{outdated ? <Trans>Update</Trans> : <Trans>Install</Trans>}
								</Button>
							) : (
								<Button size="sm" onClick={onRetry}>
									<Trans>Try again</Trans>
								</Button>
							)}
						</>
					}
				>
					{!installed && details}
				</ActionCard>
			)}
		</div>
	);
}
