import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { AccountsTable } from "./components/AccountsTable";
import { useAgentAccountActions } from "./hooks/useAgentAccountActions";
import type { AccountAgent } from "./utils/visibleQuotaAgents";

export function AgentAccounts({
	agent,
	heading,
	hideEmails = false,
	focusedAccountKey,
}: {
	agent: AccountAgent;

	/** Replaces the title, hint and load error, for a page that shows its own. */
	heading?: ReactNode;
	hideEmails?: boolean;
	focusedAccountKey?: string;
}) {
	const {
		accounts,
		managedAgent,
		isPending,
		loadFailed,
		addOptions,
		addDisabled,
		actionsFor,
		reorder,
		dialogs,
	} = useAgentAccountActions(agent);

	return (
		<section className="space-y-2">
			{heading ? (
				<div className="flex items-center gap-1.5">{heading}</div>
			) : (
				<>
					<div>
						<h3 className="text-sm font-medium">
							<Trans>Accounts</Trans>
						</h3>
						<p className="text-xs text-muted-foreground">
							{managedAgent ? (
								<Trans>
									New agent launches use your accounts in this order. Drag to
									change it.
								</Trans>
							) : (
								<Trans>Cloud workspaces use your keys in this order.</Trans>
							)}
						</p>
					</div>
					{loadFailed && (
						<p className="text-xs text-muted-foreground">
							<Trans>Can't load your Paradev accounts right now.</Trans>
						</p>
					)}
				</>
			)}

			<AccountsTable
				agent={agent}
				accounts={accounts}
				isPending={isPending}
				addOptions={addOptions}
				addDisabled={addDisabled}
				hideEmails={hideEmails}
				focusedAccountKey={focusedAccountKey}
				showLocalTag
				actionsFor={actionsFor}
				onReorder={reorder}
			/>
			{dialogs}
		</section>
	);
}
