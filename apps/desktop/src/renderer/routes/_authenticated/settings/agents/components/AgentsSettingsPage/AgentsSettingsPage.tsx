import { Trans } from "@lingui/react/macro";
import { isCloudAgentId } from "@superset/shared/cloud-agent-launch";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { Button } from "@superset/ui/button";
import { Plus } from "lucide-react";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { Fragment, useState } from "react";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import {
	type AddAccountMethod,
	AddAccountSheet,
	useAgentAccountActions,
} from "renderer/routes/_authenticated/components/AgentAccounts";
import { AccountsTable } from "renderer/routes/_authenticated/components/AgentAccounts/components/AccountsTable";
import type { AccountAgent } from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import { AgentInstallRow } from "./components/AgentInstallRow";

export function AgentsSettingsPage() {
	const cloudEnabled =
		useFeatureFlagEnabled(FEATURE_FLAGS.CLOUD_WORKSPACES) === true;
	const isDark = useIsDarkTheme();
	const [addOpen, setAddOpen] = useState(false);
	const [resume, setResume] = useState<{
		agent: AccountAgent;
		method: AddAccountMethod;
	} | null>(null);
	const claude = useAgentAccountActions("claude");
	const codex = useAgentAccountActions("codex");
	const agy = useAgentAccountActions("agy");
	const providers = [
		{ agent: "claude" as const, ...claude },
		{ agent: "codex" as const, ...codex },
		...(cloudEnabled && isCloudAgentId("agy")
			? [{ agent: "agy" as const, ...agy }]
			: []),
	];
	const groups = providers.filter((provider) => provider.accounts.length > 0);

	return (
		<div className="mx-auto w-full max-w-4xl space-y-8 p-6">
			<header className="flex items-start justify-between gap-4">
				<div>
					<h2 className="text-xl font-semibold">
						<Trans>Agents</Trans>
					</h2>
					<p className="mt-1 text-sm text-muted-foreground">
						<Trans>New agent launches use the default account.</Trans>
					</p>
				</div>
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
			</header>

			<section className="space-y-2">
				{providers.some((provider) => provider.loadFailed) && (
					<p className="text-xs text-muted-foreground">
						<Trans>Can't load your Paradev accounts right now.</Trans>
					</p>
				)}
				{groups.length > 0 ? null : claude.addDisabled ? (
					<p className="text-xs text-muted-foreground">
						<Trans>The host service on this computer is not running.</Trans>
					</p>
				) : (
					<AccountsTable accounts={[]} isPending={claude.isPending} />
				)}
				{groups.map((provider) => {
					const icon = getPresetIcon(provider.agent, isDark);
					return (
						<div key={provider.agent} className="space-y-2 pb-4">
							<h3 className="flex items-center gap-2 text-sm font-medium">
								{icon && <img src={icon} alt="" className="size-4" />}
								{QUOTA_AGENT_LABELS[provider.agent]}
							</h3>
							<AccountsTable
								agent={provider.agent}
								accounts={provider.accounts}
								showLocalTag
								actionsFor={provider.actionsFor}
							/>
						</div>
					);
				})}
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

			<section className="space-y-4">
				<AgentInstallRow agent="claude" />
				<AgentInstallRow agent="codex" />
			</section>
		</div>
	);
}
