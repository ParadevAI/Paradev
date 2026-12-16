import { Trans } from "@lingui/react/macro";
import { AccountsTable } from "renderer/routes/_authenticated/components/AgentAccounts/components/AccountsTable";
import { isManagedAgent } from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import type { AgentAccount } from "renderer/routes/_authenticated/utils/agentAccounts";

export function OtherAgentLogins({
	accounts,
	hideEmails,
	focusedAccountKey,
}: {
	accounts: AgentAccount[];
	hideEmails: boolean;
	focusedAccountKey?: string;
}) {
	const logins = accounts.filter((account) => !isManagedAgent(account.agent));
	if (logins.length === 0) return null;

	return (
		<section className="space-y-2">
			<div>
				<h3 className="text-sm font-medium">
					<Trans>Other agents on this computer</Trans>
				</h3>
				<p className="mt-1 text-xs text-muted-foreground">
					<Trans>
						These agents keep their own sign-in. Paradev shows their usage and
						limits.
					</Trans>
				</p>
			</div>
			<AccountsTable
				accounts={logins}
				hideEmails={hideEmails}
				focusedAccountKey={focusedAccountKey}
			/>
		</section>
	);
}
