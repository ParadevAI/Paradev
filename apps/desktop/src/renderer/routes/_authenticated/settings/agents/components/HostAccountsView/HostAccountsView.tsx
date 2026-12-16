import { Trans } from "@lingui/react/macro";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useFeatureFlagEnabled } from "posthog-js/react";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import { AccountsTable } from "renderer/routes/_authenticated/components/AgentAccounts/components/AccountsTable";
import {
	isManagedAgent,
	visibleQuotaAgents,
} from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { routerAccountId } from "renderer/routes/_authenticated/utils/agentAccounts";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import { useUsageEmails } from "../../hooks/useUsageEmails";
import { AccountsToolbar } from "../AccountsToolbar";

export function HostAccountsView({
	hostUrl,
	focusedAccountKey,
}: {
	hostUrl: string;
	focusedAccountKey?: string;
}) {
	const { quotaQuery, routerQuery, accounts, refresh, isRefreshing } =
		useAgentAccounts(hostUrl);
	const cloudEnabled =
		useFeatureFlagEnabled(FEATURE_FLAGS.CLOUD_WORKSPACES) === true;
	const isDark = useIsDarkTheme();
	const { hideEmails } = useUsageEmails();
	const isBusy = quotaQuery.isFetching || isRefreshing;

	return (
		<div className="mx-auto w-full max-w-4xl space-y-6 p-6">
			<header className="flex items-start justify-between gap-4">
				<div>
					<h2 className="text-xl font-semibold">
						<Trans>Agents</Trans>
					</h2>
					<p className="mt-1 text-sm text-muted-foreground">
						<Trans>
							Accounts on the computer that runs this workspace. Manage them on
							that computer.
						</Trans>
					</p>
				</div>
			</header>

			<div className="flex justify-end">
				<AccountsToolbar isBusy={isBusy} onRefresh={refresh} />
			</div>

			{routerQuery.isError && (
				<p className="text-xs text-muted-foreground">
					<Trans>Can't load your Paradev accounts right now.</Trans>
				</p>
			)}

			{visibleQuotaAgents(accounts).map((agent) => {
				const icon = getPresetIcon(agent, isDark);
				const agentAccounts = accounts.filter(
					(account) => account.agent === agent,
				);
				return (
					<section key={agent} className="space-y-2">
						<div className="flex items-center gap-1.5">
							{icon && <img src={icon} alt="" className="size-3.5" />}
							<span className="text-xs font-medium">
								{QUOTA_AGENT_LABELS[agent]}
							</span>
						</div>
						<AccountsTable
							agent={agent}
							accounts={agentAccounts}
							isPending={quotaQuery.isPending}
							hideEmails={hideEmails}
							showLocalTag={
								isManagedAgent(agent) &&
								(cloudEnabled ||
									agentAccounts.some(
										(account) => routerAccountId(account) !== null,
									))
							}
							focusedAccountKey={focusedAccountKey}
						/>
					</section>
				);
			})}
		</div>
	);
}
