import { Trans } from "@lingui/react/macro";
import { recordingMaskProps } from "@superset/shared/posthog-privacy";
import { Button } from "@superset/ui/button";
import {
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { LuRotateCcw } from "react-icons/lu";
import { isCloudAgentReady } from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import type { CloudAccountAgent } from "../../types";
import { AgentAccountRow } from "./components/AgentAccountRow";

interface AgentAccountListProps {
	agents: readonly CloudAccountAgent[];
	pickedAgentId: string | null;
	loadError?: string | null;
	onOpenAgent: (agentId: string) => void;
	onContinue: () => void;
	onRetry?: () => void;
	/** Leaves onboarding that the app opened on its own. */
	onSkip?: () => void;
}

export function AgentAccountList({
	agents,
	pickedAgentId,
	loadError = null,
	onOpenAgent,
	onContinue,
	onRetry,
	onSkip,
}: AgentAccountListProps) {
	const addedCount = agents.filter(isCloudAgentReady).length;
	const missingAgent = agents.find(
		(agent) => agent.id === pickedAgentId && !isCloudAgentReady(agent),
	);
	const missingLabel = missingAgent?.label;
	return (
		<>
			<DialogHeader className="px-5 pt-5 pb-4 text-left">
				<DialogTitle className="text-base leading-tight">
					<Trans>Add your agent accounts</Trans>
				</DialogTitle>
				<DialogDescription className="text-sm leading-snug">
					<Trans>
						Cloud workspaces run each agent on its own account. Add the agents
						you use. You can add more later in Settings → Agents.
					</Trans>
				</DialogDescription>
			</DialogHeader>
			<div className="flex flex-col gap-3 px-5 pb-5">
				{loadError && (
					<div
						className="flex items-start gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs"
						role="alert"
					>
						<div className="min-w-0 flex-1 space-y-0.5">
							<p className="font-medium text-destructive">
								<Trans>Could not load your agent accounts.</Trans>
							</p>
							<p
								{...recordingMaskProps}
								className="break-words text-muted-foreground"
							>
								{loadError}
							</p>
						</div>
						{onRetry && (
							<Button
								className="h-7 shrink-0"
								onClick={onRetry}
								size="sm"
								variant="outline"
							>
								<LuRotateCcw className="size-3.5" />
								<Trans>Retry</Trans>
							</Button>
						)}
					</div>
				)}
				<div className="divide-y divide-border overflow-hidden rounded-md border border-border">
					{agents.map((agent) => (
						<AgentAccountRow
							agent={agent}
							key={agent.id}
							onOpen={() => onOpenAgent(agent.id)}
						/>
					))}
				</div>
			</div>
			<DialogFooter className="items-center border-t border-border/70 bg-muted/20 px-5 py-3">
				<span className="flex-1 text-xs text-muted-foreground">
					{loadError ? null : missingLabel ? (
						<Trans>Add {missingLabel} to continue.</Trans>
					) : addedCount === 0 ? (
						<Trans>Add at least one agent to continue.</Trans>
					) : (
						<Trans>{addedCount} added</Trans>
					)}
				</span>
				{onSkip && (
					<Button onClick={onSkip} size="sm" variant="ghost">
						<Trans>Skip</Trans>
					</Button>
				)}
				<Button
					disabled={!!loadError || addedCount === 0 || !!missingLabel}
					onClick={onContinue}
					size="sm"
				>
					<Trans>Continue</Trans>
				</Button>
			</DialogFooter>
		</>
	);
}
