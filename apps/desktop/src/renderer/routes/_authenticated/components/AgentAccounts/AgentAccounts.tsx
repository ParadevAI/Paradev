import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { type ReactNode, useCallback, useState } from "react";
import { useHostRouterAccounts } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { useHostUsageQuota } from "renderer/hooks/host-service/useHostUsageQuota";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { CloudAuthDialog } from "renderer/routes/_authenticated/components/CloudAuthDialog";
import { useAgentCredential } from "renderer/routes/_authenticated/hooks/useAgentCredential";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import { AccountsTable } from "./components/AccountsTable";
import {
	AddAccountDialog,
	type SwitchSignInTarget,
} from "./components/AddAccountDialog";
import { AddApiKeyDialog } from "./components/AddApiKeyDialog";
import { ChatgptSignInDialog } from "./components/ChatgptSignInDialog";
import { RemoveAccountDialog } from "./components/RemoveAccountDialog";
import {
	RestartSessionsDialog,
	type RestartSessionsPrompt,
} from "./components/RestartSessionsDialog";
import { useRemoveUsageAccount } from "./hooks/useRemoveUsageAccount";
import { useRestartAgentSessions } from "./hooks/useRestartAgentSessions";
import { useSetDefaultUsageAccount } from "./hooks/useSetDefaultUsageAccount";
import { dedupeUsageAccounts } from "./utils/dedupeUsageAccounts";
import {
	mergeRouterAccounts,
	routerAccountId,
} from "./utils/routerUsageAccounts";
import type { ManagedAgent } from "./utils/visibleQuotaAgents";

export function AgentAccounts({
	agent,
	label,
	cloudEnabled,
	hostUrl: hostUrlOverride,
	heading,
	description,
	hideEmails = false,
	focusedAccountKey,
}: {
	agent: ManagedAgent;
	label: string;
	cloudEnabled: boolean;
	hostUrl?: string | null;
	heading?: ReactNode;
	description?: ReactNode;
	hideEmails?: boolean;
	focusedAccountKey?: string;
}) {
	const { t } = useLingui();
	const cloud = useAgentCredential(agent, { enabled: cloudEnabled });
	const [cloudDialogOpen, setCloudDialogOpen] = useState(false);
	const { activeHostUrl } = useLocalHostService();
	const hostUrl =
		hostUrlOverride === undefined ? activeHostUrl : hostUrlOverride;
	const quotaQuery = useHostUsageQuota(hostUrl);
	const routerQuery = useHostRouterAccounts(hostUrl);
	const [chatgptOpen, setChatgptOpen] = useState(false);
	const [apiKeyOpen, setApiKeyOpen] = useState(false);
	const [routerBusy, setRouterBusy] = useState(false);
	const setDefault = useSetDefaultUsageAccount(hostUrl);
	const removeAccount = useRemoveUsageAccount(hostUrl);
	const { countRestartCandidates, restartMutation } =
		useRestartAgentSessions(hostUrl);
	const [isDialogOpen, setIsDialogOpen] = useState(false);
	const [switchTarget, setSwitchTarget] = useState<SwitchSignInTarget | null>(
		null,
	);
	const [removeTarget, setRemoveTarget] = useState<UsageAccount | null>(null);
	const [restartPrompt, setRestartPrompt] =
		useState<RestartSessionsPrompt | null>(null);

	const localAccounts = dedupeUsageAccounts(quotaQuery.data ?? []).filter(
		(account) => account.agent === agent,
	);
	const accounts = mergeRouterAccounts(
		agent,
		routerQuery.data?.accounts ?? [],
		localAccounts,
	);
	const hasRouterAccounts = accounts.some(
		(account) => routerAccountId(account) !== null,
	);

	const changeRouterAccount = async (
		change: (
			client: ReturnType<typeof getHostServiceClientByUrl>["agentRouter"],
		) => Promise<unknown>,
	) => {
		if (!hostUrl) return false;
		setRouterBusy(true);
		try {
			await change(getHostServiceClientByUrl(hostUrl).agentRouter);
			await routerQuery.invalidate();
			return true;
		} catch (error) {
			toast.error(errorMessage(error));
			return false;
		} finally {
			setRouterBusy(false);
		}
	};
	const providerLabel = QUOTA_AGENT_LABELS[agent];
	const openAddAccount = () => {
		setSwitchTarget(null);
		setIsDialogOpen(true);
	};

	const showMadeDefaultToast = (accountLabel: string) => {
		toast.success(
			t({
				message: `New ${providerLabel} agents will use ${accountLabel}.`,
			}),
			{
				description: t({
					message: "Relaunch running agents to switch them.",
				}),
			},
		);
	};

	const handleDefaultSwitched = async (accountLabel: string) => {
		let candidateCount = 0;
		try {
			candidateCount = await countRestartCandidates(agent);
		} catch {
			// Fall through to the plain toast.
		}
		if (candidateCount > 0) {
			setRestartPrompt({
				agent,
				providerLabel,
				accountLabel,
				count: candidateCount,
			});
			return;
		}
		showMadeDefaultToast(accountLabel);
	};

	const makeDefaultAccount = (account: UsageAccount) => {
		const id = routerAccountId(account);
		if (id) {
			void changeRouterAccount((client) =>
				client.setDefault.mutate({ id }),
			).then((changed) => {
				if (changed)
					void handleDefaultSwitched(
						account.label ?? account.email ?? account.sourceLabel,
					);
			});
			return;
		}
		setDefault.mutate(
			{ agent, selection: account.selection },
			{
				onSuccess: () => {
					void handleDefaultSwitched(account.email ?? account.sourceLabel);
				},
				onError: (error) => toast.error(errorMessage(error)),
			},
		);
	};

	const openSwitchSignIn = (account: UsageAccount) => {
		setSwitchTarget({
			agent,
			credentialKind: account.credentialKind,
			selection: account.selection,
			label:
				account.selection === null
					? (account.email ?? account.sourceLabel)
					: account.sourceLabel,
		});
		setIsDialogOpen(true);
	};

	const [isRefreshing, setIsRefreshing] = useState(false);
	const invalidateRouter = routerQuery.invalidate;
	const onChatgptSignedIn = useCallback(() => {
		setChatgptOpen(false);
		toast.success(t({ message: "ChatGPT account added." }));
		void invalidateRouter();
	}, [invalidateRouter, t]);
	const refresh = () => {
		void routerQuery.invalidate();
		setIsRefreshing(true);
		void quotaQuery
			.refresh()
			.catch(() => {})
			.finally(() => setIsRefreshing(false));
	};

	return (
		<section className="space-y-2">
			<div>
				{heading ?? (
					<h3 className="text-sm font-medium">
						<Trans>Accounts</Trans>
					</h3>
				)}
				{description === undefined ? (
					<p className="text-xs text-muted-foreground">
						<Trans>New agent launches use the default account.</Trans>
					</p>
				) : (
					description
				)}
			</div>

			{routerQuery.isError && (
				<p className="text-xs text-muted-foreground">
					<Trans>
						Can't reach Paradev's router. Agents use the accounts on this
						machine.
					</Trans>
				</p>
			)}

			<AccountsTable
				agent={agent}
				accounts={accounts}
				isPending={quotaQuery.isPending}
				addOptions={
					agent === "claude"
						? [
								{
									label: t({ message: "Claude subscription" }),
									onSelect: openAddAccount,
								},
								{
									label: t({ message: "API key" }),
									onSelect: () => setApiKeyOpen(true),
								},
							]
						: [
								{
									label: t({ message: "Sign in with ChatGPT" }),
									onSelect: () => setChatgptOpen(true),
								},
								{
									label: t({ message: "API key" }),
									onSelect: () => setApiKeyOpen(true),
								},
							]
				}
				addDisabled={!hostUrl}
				hideEmails={hideEmails}
				focusedAccountKey={focusedAccountKey}
				showLocalTag={cloudEnabled || hasRouterAccounts}
				actionsFor={(account) => {
					const id = routerAccountId(account);
					if (id) {
						return {
							onMakeDefault: () => makeDefaultAccount(account),
							onSwitchSignIn: null,
							onRemove: () => setRemoveTarget(account),
							onRefresh: () =>
								void changeRouterAccount((client) =>
									client.refreshQuota.mutate({ id }),
								),
							isSwitching: routerBusy,
							isRefreshing: routerBusy,
						};
					}
					return {
						onMakeDefault: () => makeDefaultAccount(account),
						onSwitchSignIn: () => openSwitchSignIn(account),
						onRemove:
							account.selection !== null
								? () => setRemoveTarget(account)
								: null,
						onRefresh: refresh,
						isSwitching: setDefault.isPending,
						isRefreshing,
					};
				}}
			/>

			<RemoveAccountDialog
				account={removeTarget}
				onOpenChange={(open) => {
					if (!open) setRemoveTarget(null);
				}}
				isRemoving={removeAccount.isPending || routerBusy}
				onConfirm={() => {
					if (!removeTarget) return;
					const id = routerAccountId(removeTarget);
					if (id) {
						void changeRouterAccount((client) =>
							client.remove.mutate({ id }),
						).then((removed) => {
							if (removed) setRemoveTarget(null);
						});
						return;
					}
					if (removeTarget.selection === null) return;
					removeAccount.mutate(
						{ agent, selection: removeTarget.selection },
						{
							onSuccess: () => {
								const removedLabel =
									removeTarget.email ?? removeTarget.sourceLabel;
								toast.success(t({ message: `Removed ${removedLabel}.` }));
								setRemoveTarget(null);
							},
							onError: (error) => toast.error(errorMessage(error)),
						},
					);
				}}
			/>

			<RestartSessionsDialog
				prompt={restartPrompt}
				onDecline={() => {
					if (!restartPrompt) return;
					const { accountLabel } = restartPrompt;
					setRestartPrompt(null);
					showMadeDefaultToast(accountLabel);
				}}
				onConfirm={() => {
					if (!restartPrompt) return;
					const { accountLabel } = restartPrompt;
					setRestartPrompt(null);
					restartMutation.mutate(
						{ agent },
						{
							onSuccess: () => {
								toast.success(
									t({ message: `Restarting agents on ${accountLabel}.` }),
									{
										description: t({
											message: "Each session resumes where it left off.",
										}),
									},
								);
							},
							onError: (error) => toast.error(errorMessage(error)),
						},
					);
				}}
			/>

			{cloudEnabled && (
				<CloudAuthDialog
					accountLabel={cloud.accountLabel}
					chooseMethod={cloud.chooseMethod}
					disconnect={cloud.disconnect}
					label={label}
					onOpenChange={setCloudDialogOpen}
					open={cloudDialogOpen}
					presetId={agent}
					save={cloud.save}
					setManual={cloud.setManual}
					signedIn={cloud.signedIn}
					state={cloud.state}
				/>
			)}

			{hostUrl && agent === "codex" && (
				<ChatgptSignInDialog
					hostUrl={hostUrl}
					open={chatgptOpen}
					onOpenChange={setChatgptOpen}
					onSignedIn={onChatgptSignedIn}
				/>
			)}
			{hostUrl && (
				<AddApiKeyDialog
					hostUrl={hostUrl}
					agent={agent}
					providerLabel={providerLabel}
					open={apiKeyOpen}
					onOpenChange={setApiKeyOpen}
					onAdded={() => void routerQuery.invalidate()}
				/>
			)}

			<AddAccountDialog
				open={isDialogOpen}
				onOpenChange={(open) => {
					setIsDialogOpen(open);
					if (!open) setSwitchTarget(null);
				}}
				agent={agent}
				switchTarget={switchTarget}
				hostUrl={hostUrl}
				onDefaultSwitched={(_agent, accountLabel) => {
					void handleDefaultSwitched(accountLabel);
				}}
				onAccountAdded={refresh}
				cloud={
					cloudEnabled
						? {
								credential: cloud,
								onMoreOptions: () => {
									setIsDialogOpen(false);
									setCloudDialogOpen(true);
								},
							}
						: null
				}
			/>
		</section>
	);
}
