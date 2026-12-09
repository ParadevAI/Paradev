import { Trans } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LuEye, LuEyeOff, LuRefreshCw } from "react-icons/lu";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import { useHostRouterAccounts } from "renderer/hooks/host-service/useHostAgentRouter";
import { useHostUsageQuota } from "renderer/hooks/host-service/useHostUsageQuota";
import { AccountsTable } from "renderer/routes/_authenticated/components/AgentAccounts/components/AccountsTable";
import { dedupeUsageAccounts } from "renderer/routes/_authenticated/components/AgentAccounts/utils/dedupeUsageAccounts";
import {
	mergeRouterAccounts,
	routerAccountId,
} from "renderer/routes/_authenticated/components/AgentAccounts/utils/routerUsageAccounts";
import {
	isManagedAgent,
	visibleQuotaAgents,
} from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import { LeaderboardCard } from "../LeaderboardCard";
import { UsageHistorySection } from "../UsageHistorySection";

export function UsageView({
	hostUrl,
	focusedAccountKey,
	focusedAgent,
}: {
	hostUrl: string | null;
	focusedAccountKey?: string;
	focusedAgent?: string;
}) {
	const quotaQuery = useHostUsageQuota(hostUrl);
	const routerQuery = useHostRouterAccounts(hostUrl);
	const isDark = useIsDarkTheme();
	const [isRefreshing, setIsRefreshing] = useState(false);
	const [hideEmails, setHideEmails] = useState(false);

	const localAccounts = dedupeUsageAccounts(quotaQuery.data ?? []);
	const routerAccounts = routerQuery.data?.accounts ?? [];
	const localDefaultAgents = routerQuery.data?.localDefaultAgents ?? [];
	const accounts = visibleQuotaAgents(localAccounts).flatMap((agent) => {
		const agentAccounts = localAccounts.filter(
			(account) => account.agent === agent,
		);
		return isManagedAgent(agent)
			? mergeRouterAccounts(
					agent,
					routerAccounts,
					agentAccounts,
					localDefaultAgents.includes(agent),
				)
			: agentAccounts;
	});
	const isBusy = quotaQuery.isFetching || isRefreshing;

	return (
		<div className="mx-auto flex min-h-full w-full max-w-5xl flex-col gap-3 px-6 py-4">
			<LeaderboardCard hostUrl={hostUrl} />
			<div className="flex items-center gap-2">
				<span className="ml-auto text-[10px] text-muted-foreground">
					<Trans>Official quota · refreshes every 5 min</Trans>
				</span>
				<Button
					variant="ghost"
					size="sm"
					className="h-6 gap-1 px-1.5 text-[10px] text-muted-foreground"
					aria-pressed={hideEmails}
					onClick={() => setHideEmails((hidden) => !hidden)}
				>
					{hideEmails ? (
						<LuEye className="size-3" />
					) : (
						<LuEyeOff className="size-3" />
					)}
					{hideEmails ? <Trans>Show emails</Trans> : <Trans>Hide emails</Trans>}
				</Button>
				<Button
					variant="ghost"
					size="icon"
					className="size-6"
					disabled={isBusy || !hostUrl}
					onClick={() => {
						setIsRefreshing(true);
						void quotaQuery
							.refresh()
							// A failed refresh keeps the last good data; the next poll retries.
							.catch(() => {})
							.finally(() => setIsRefreshing(false));
					}}
				>
					<SpinningIcon
						icon={LuRefreshCw}
						className={cn("size-3", isBusy && "animate-spin")}
					/>
				</Button>
			</div>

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
							{isManagedAgent(agent) && (
								<Link
									to="/settings/agents/$agentId"
									params={{ agentId: agent }}
									className="ml-auto text-[11px] text-muted-foreground hover:text-foreground hover:underline"
								>
									<Trans>Manage accounts</Trans>
								</Link>
							)}
						</div>
						<AccountsTable
							agent={agent}
							accounts={agentAccounts}
							isPending={quotaQuery.isPending}
							hideEmails={hideEmails}
							showLocalTag={agentAccounts.some(
								(account) => routerAccountId(account) !== null,
							)}
							focusedAccountKey={
								!focusedAgent || focusedAgent === agent
									? focusedAccountKey
									: undefined
							}
						/>
					</section>
				);
			})}

			<UsageHistorySection hostUrl={hostUrl} />
		</div>
	);
}
