import { Trans } from "@lingui/react/macro";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import { AccountsTable } from "renderer/routes/_authenticated/components/AgentAccounts/components/AccountsTable";
import {
	isManagedAgent,
	visibleQuotaAgents,
} from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import type { AgentAccount } from "renderer/routes/_authenticated/utils/agentAccounts";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";

export function OtherAgentLogins({
	accounts,
	isPending,
	focusedAccountKey,
}: {
	accounts: AgentAccount[];
	isPending: boolean;
	focusedAccountKey?: string;
}) {
	const isDark = useIsDarkTheme();
	const agents = visibleQuotaAgents(accounts).filter(
		(agent) => !isManagedAgent(agent),
	);
	if (agents.length === 0) return null;

	return (
		<section className="space-y-4">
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
			{agents.map((agent) => {
				const icon = getPresetIcon(agent, isDark);
				return (
					<div key={agent} className="space-y-2">
						<div className="flex items-center gap-1.5">
							{icon && <img src={icon} alt="" className="size-3.5" />}
							<span className="text-xs font-medium">
								{QUOTA_AGENT_LABELS[agent]}
							</span>
						</div>
						<AccountsTable
							agent={agent}
							accounts={accounts.filter((account) => account.agent === agent)}
							isPending={isPending}
							focusedAccountKey={focusedAccountKey}
						/>
					</div>
				);
			})}
		</section>
	);
}
