import { Trans } from "@lingui/react/macro";
import { isCloudAgentId } from "@superset/shared/cloud-agent-launch";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { Button } from "@superset/ui/button";
import { Plus } from "lucide-react";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { Fragment, useState } from "react";
import { useParadevShell } from "renderer/hooks/useParadevShell";
import {
	type AddAccountMethod,
	AddAccountSheet,
	useAgentAccountActions,
} from "renderer/routes/_authenticated/components/AgentAccounts";
import { AccountsTable } from "renderer/routes/_authenticated/components/AgentAccounts/components/AccountsTable";
import { useRestartRunningAgents } from "renderer/routes/_authenticated/components/AgentAccounts/hooks/useRestartRunningAgents";
import { useSetAccountOrder } from "renderer/routes/_authenticated/components/AgentAccounts/hooks/useSetAccountOrder";
import {
	type AccountAgent,
	MANAGED_AGENTS,
} from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import type { AgentAccount } from "renderer/routes/_authenticated/utils/agentAccounts";
import { useUsageEmails } from "../../hooks/useUsageEmails";
import { AccountsToolbar } from "../AccountsToolbar";
import { AgentInstallRow } from "./components/AgentInstallRow";
import { OtherAgentLogins } from "./components/OtherAgentLogins";
import { UsageRingsToggle } from "./components/UsageRingsToggle";

export function AgentsSettingsPage({
	focusedAccountKey,
}: {
	focusedAccountKey?: string;
}) {
	const cloudEnabled =
		useFeatureFlagEnabled(FEATURE_FLAGS.CLOUD_WORKSPACES) === true;
	const hasRail = useParadevShell();
	const [addOpen, setAddOpen] = useState(false);
	const [resume, setResume] = useState<{
		agent: AccountAgent;
		method: AddAccountMethod;
	} | null>(null);
	const { activeHostUrl } = useLocalHostService();
	const restartRunning = useRestartRunningAgents(activeHostUrl);
	const claude = useAgentAccountActions("claude", restartRunning.offer);
	const codex = useAgentAccountActions("codex", restartRunning.offer);
	const agy = useAgentAccountActions("agy");
	const providers = [
		{ agent: "claude" as const, ...claude },
		{ agent: "codex" as const, ...codex },
		...(cloudEnabled && isCloudAgentId("agy")
			? [{ agent: "agy" as const, ...agy }]
			: []),
	];
	const {
		orderedAccounts,
		accounts: hostAccounts,
		quotaQuery,
		refresh,
		isRefreshing,
	} = useAgentAccounts(activeHostUrl);
	const { hideEmails } = useUsageEmails();
	const { setOrder } = useSetAccountOrder(activeHostUrl, restartRunning.offer);
	const providerOf = (account: AgentAccount) =>
		providers.find((provider) => provider.agent === account.agent);
	const accounts = orderedAccounts.filter(providerOf);

	return (
		<div className="mx-auto w-full max-w-4xl space-y-8 p-6">
			<header className="flex items-start justify-between gap-4">
				<div>
					<h2 className="text-xl font-semibold">
						<Trans>Agents</Trans>
					</h2>
					<p className="mt-1 text-sm text-muted-foreground">
						<Trans>
							New agent launches use your accounts in this order. Drag to change
							it.
						</Trans>
					</p>
				</div>
				<div className="flex items-center gap-2">
					<AccountsToolbar
						isBusy={quotaQuery.isFetching || isRefreshing}
						onRefresh={refresh}
					/>
					<Button
						size="sm"
						disabled={claude.addDisabled}
						onClick={() => {
							setResume(null);
							setAddOpen(true);
						}}
					>
						<Plus className="size-3.5" />
						<Trans>Add account</Trans>
					</Button>
				</div>
			</header>

			<section className="space-y-2">
				{providers.some((provider) => provider.loadFailed) && (
					<p className="text-xs text-muted-foreground">
						<Trans>Can't load your Paradev accounts right now.</Trans>
					</p>
				)}
				{accounts.length === 0 && claude.addDisabled ? (
					<p className="text-xs text-muted-foreground">
						<Trans>The host service on this computer is not running.</Trans>
					</p>
				) : (
					<AccountsTable
						accounts={accounts}
						isPending={accounts.length === 0 && claude.isPending}
						showLocalTag
						hideEmails={hideEmails}
						focusedAccountKey={focusedAccountKey}
						actionsFor={(account) => providerOf(account)?.actionsFor(account)}
						onReorder={setOrder}
						runningAgents={{
							count: restartRunning.countOf(MANAGED_AGENTS),
							onRestart: () => restartRunning.ask(MANAGED_AGENTS),
						}}
					/>
				)}
				{restartRunning.dialog}
				{providers.map((provider) => (
					<Fragment key={provider.agent}>{provider.dialogs}</Fragment>
				))}
				<AddAccountSheet
					open={addOpen}
					onOpenChange={setAddOpen}
					agents={providers.map((provider) => provider.agent)}
					resume={resume}
					onContinue={(agent, method) => {
						setAddOpen(false);
						providers
							.find((provider) => provider.agent === agent)
							?.startAdd(method, () => {
								setResume({ agent, method });
								setAddOpen(true);
							});
					}}
				/>
			</section>

			<OtherAgentLogins
				accounts={hostAccounts}
				hideEmails={hideEmails}
				focusedAccountKey={focusedAccountKey}
			/>

			{hasRail && (
				<section>
					<UsageRingsToggle />
				</section>
			)}

			<section className="space-y-4">
				<AgentInstallRow agent="claude" />
				<AgentInstallRow agent="codex" />
			</section>
		</div>
	);
}
