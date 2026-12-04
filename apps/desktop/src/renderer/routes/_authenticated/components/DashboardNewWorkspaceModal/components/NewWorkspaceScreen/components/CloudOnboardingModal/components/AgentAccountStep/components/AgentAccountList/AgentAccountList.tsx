import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import type { CloudAccountAgent } from "../../types";
import { AgentAccountRow } from "./components/AgentAccountRow";

interface AgentAccountListProps {
	agents: readonly CloudAccountAgent[];
	/** The only step in the modal, so it carries the modal's title. */
	standalone: boolean;
	onOpenAgent: (agentId: string) => void;
	onContinue: () => void;
}

export function AgentAccountList({
	agents,
	standalone,
	onOpenAgent,
	onContinue,
}: AgentAccountListProps) {
	const addedCount = agents.filter(
		(agent) => agent.cloudAccountLabel !== null,
	).length;
	return (
		<>
			<DialogHeader className="px-5 pt-5 pb-4 text-left">
				<DialogTitle className="text-base leading-tight">
					{standalone ? (
						<Trans>Get started with cloud</Trans>
					) : (
						<Trans>Add your agent accounts</Trans>
					)}
				</DialogTitle>
				<DialogDescription className="text-sm leading-snug">
					<Trans>
						Cloud workspaces run each agent on its own account. Add the agents
						you use. You can add more later in Settings → Agents.
					</Trans>
				</DialogDescription>
			</DialogHeader>
			<div className="px-5 pb-5">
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
					{addedCount > 0 ? (
						<Trans>{addedCount} added</Trans>
					) : (
						<Trans>Add at least one agent to continue.</Trans>
					)}
				</span>
				<Button disabled={addedCount === 0} onClick={onContinue} size="sm">
					<Trans>Continue</Trans>
				</Button>
			</DialogFooter>
		</>
	);
}
