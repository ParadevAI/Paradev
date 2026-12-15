import { Trans } from "@lingui/react/macro";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { Link } from "@tanstack/react-router";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { LuEye, LuEyeOff, LuRefreshCw } from "react-icons/lu";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import { AgentAccounts } from "renderer/routes/_authenticated/components/AgentAccounts";
import { AccountsTable } from "renderer/routes/_authenticated/components/AgentAccounts/components/AccountsTable";
import {
	isManagedAgent,
	visibleQuotaAgents,
} from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { routerAccountId } from "renderer/routes/_authenticated/utils/agentAccounts";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import { useUsageEmails } from "../../hooks/useUsageEmails";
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
	const { quotaQuery, routerQuery, accounts, refresh, isRefreshing } =
		useAgentAccounts(hostUrl);
	const cloudEnabled =
		useFeatureFlagEnabled(FEATURE_FLAGS.CLOUD_WORKSPACES) === true;
	const isDark = useIsDarkTheme();
	const { hideEmails, toggleEmails } = useUsageEmails();
	const { activeHostUrl } = useLocalHostService();
	const managesAccounts = hostUrl !== null && hostUrl === activeHostUrl;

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
					onClick={toggleEmails}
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
					onClick={refresh}
				>
					<SpinningIcon
						icon={LuRefreshCw}
						className={cn("size-3", isBusy && "animate-spin")}
					/>
				</Button>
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
				const focused =
					!focusedAgent || focusedAgent === agent
						? focusedAccountKey
						: undefined;
				const heading = (
					<>
						{icon && <img src={icon} alt="" className="size-3.5" />}
						<span className="text-xs font-medium">
							{QUOTA_AGENT_LABELS[agent]}
						</span>
					</>
				);
				if (isManagedAgent(agent) && managesAccounts) {
					return (
						<AgentAccounts
							key={`${agent}:${activeHostUrl}`}
							agent={agent}
							cloudEnabled={cloudEnabled}
							heading={heading}
							hideEmails={hideEmails}
							focusedAccountKey={focused}
						/>
					);
				}
				return (
					<section key={agent} className="space-y-2">
						<div className="flex items-center gap-1.5">
							{heading}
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
							showLocalTag={
								isManagedAgent(agent) &&
								(cloudEnabled ||
									agentAccounts.some(
										(account) => routerAccountId(account) !== null,
									))
							}
							focusedAccountKey={focused}
						/>
					</section>
				);
			})}

			<UsageHistorySection hostUrl={hostUrl} />
		</div>
	);
}
