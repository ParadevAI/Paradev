import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { type ReactNode, useState } from "react";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import {
	type AgentAccount,
	agentAccountName,
	loginToSelect,
	routerAccountId,
} from "renderer/routes/_authenticated/utils/agentAccounts";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import { AccountsTable } from "./components/AccountsTable";
import {
	AddAccountDialog,
	type SwitchSignInTarget,
} from "./components/AddAccountDialog";
import { AddApiKeyDialog } from "./components/AddApiKeyDialog";
import { ChatgptSignInDialog } from "./components/ChatgptSignInDialog";
import {
	MakeDefaultDialog,
	type MakeDefaultPrompt,
} from "./components/MakeDefaultDialog";
import { RemoveAccountDialog } from "./components/RemoveAccountDialog";
import { useReconnectRouterAccount } from "./hooks/useReconnectRouterAccount";
import { useRemoveUsageAccount } from "./hooks/useRemoveUsageAccount";
import { useRestartAgentSessions } from "./hooks/useRestartAgentSessions";
import { useSetDefaultUsageAccount } from "./hooks/useSetDefaultUsageAccount";
import { type AccountAgent, isManagedAgent } from "./utils/visibleQuotaAgents";

export function AgentAccounts({
	agent,
	cloudEnabled,
	heading,
	hideEmails = false,
	focusedAccountKey,
}: {
	agent: AccountAgent;
	cloudEnabled: boolean;
	/** Replaces the title, hint and load error, for a page that shows its own. */
	heading?: ReactNode;
	hideEmails?: boolean;
	focusedAccountKey?: string;
}) {
	const { t } = useLingui();
	const { activeHostUrl: hostUrl } = useLocalHostService();
	const { routerQuery, quotaQuery, accountsFor, refresh, isRefreshing } =
		useAgentAccounts(hostUrl);
	const [chatgptOpen, setChatgptOpen] = useState(false);
	const [apiKeyOpen, setApiKeyOpen] = useState(false);
	const [routerBusy, setRouterBusy] = useState(false);
	const [preparingDefault, setPreparingDefault] = useState(false);
	const setDefault = useSetDefaultUsageAccount(hostUrl);
	const removeAccount = useRemoveUsageAccount(hostUrl);
	const { countRestartCandidates, restartMutation } =
		useRestartAgentSessions(hostUrl);
	const [isDialogOpen, setIsDialogOpen] = useState(false);
	const [switchTarget, setSwitchTarget] = useState<SwitchSignInTarget | null>(
		null,
	);
	const [removeTarget, setRemoveTarget] = useState<UsageAccount | null>(null);
	const [makeDefault, setMakeDefault] = useState<{
		account: AgentAccount;
		prompt: MakeDefaultPrompt;
	} | null>(null);
	const reconnect = useReconnectRouterAccount(hostUrl);
	const [addAccountName, setAddAccountName] = useState<string | undefined>();

	const managedAgent = isManagedAgent(agent) ? agent : null;
	const accounts = accountsFor(agent);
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
	const openAddAccount = (name?: string) => {
		setSwitchTarget(null);
		setAddAccountName(name);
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

	const accountLabelOf = (account: UsageAccount) =>
		agentAccountName(account) ?? providerLabel;

	const askMakeDefault = async (account: AgentAccount) => {
		setPreparingDefault(true);
		let runningCount = 0;
		try {
			if (managedAgent)
				runningCount = await countRestartCandidates(managedAgent);
		} catch {
			// Ask without the restart choice.
		}
		setPreparingDefault(false);
		setMakeDefault({
			account,
			prompt: {
				providerLabel,
				accountLabel: accountLabelOf(account),
				runningCount,
			},
		});
	};

	const restartRunningAgents = (accountLabel: string) => {
		if (!managedAgent) return;
		restartMutation.mutate(
			{ agent: managedAgent },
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
	};

	const makeDefaultAccount = (
		account: AgentAccount,
		restartRunning: boolean,
	) => {
		const accountLabel = accountLabelOf(account);
		const onSwitched = () => {
			if (restartRunning) restartRunningAgents(accountLabel);
			else showMadeDefaultToast(accountLabel);
		};
		const login = loginToSelect(
			account,
			routerQuery.data?.localDefaultAgents?.includes(agent) ?? false,
		);
		const id = routerAccountId(account);
		if (!login && id) {
			void changeRouterAccount((client) =>
				client.setDefault.mutate({ id }),
			).then((changed) => {
				if (changed) onSwitched();
			});
			return;
		}
		if (!managedAgent || !login) return;
		setDefault.mutate(
			{ agent: managedAgent, selection: login.selection },
			{
				onSuccess: () => {
					void routerQuery.invalidate();
					onSwitched();
				},
				onError: (error) => toast.error(errorMessage(error)),
			},
		);
	};

	const openSwitchSignIn = (account: UsageAccount) => {
		setSwitchTarget({
			credentialKind: account.credentialKind,
			selection: account.selection,
			label:
				account.selection === null
					? (account.email ?? account.sourceLabel)
					: account.sourceLabel,
		});
		setIsDialogOpen(true);
	};

	const startReconnect = (account: UsageAccount) => {
		const id = routerAccountId(account);
		const routerAccounts = routerQuery.data?.accounts ?? [];
		const signedOut = routerAccounts.find((candidate) => candidate.id === id);
		if (!signedOut) {
			openSwitchSignIn(account);
			return;
		}
		const localDefault =
			routerQuery.data?.localDefaultAgents?.includes(agent) ?? false;
		reconnect.start(
			signedOut,
			routerAccounts,
			signedOut.isDefault && !localDefault,
		);
		if (signedOut.kind === "api_key") setApiKeyOpen(true);
		else if (agent === "codex") setChatgptOpen(true);
		else openAddAccount(signedOut.label ?? undefined);
	};

	const onRouterAccountAdded = () => {
		void reconnect
			.finish((account) =>
				showMadeDefaultToast(agentAccountName(account) ?? providerLabel),
			)
			.catch((error) => toast.error(errorMessage(error)))
			.finally(() => void routerQuery.invalidate());
	};
	const onChatgptSignedIn = () => {
		setChatgptOpen(false);
		toast.success(t({ message: "ChatGPT account added." }));
		onRouterAccountAdded();
	};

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
								<Trans>New agent launches use the default account.</Trans>
							) : (
								<Trans>Cloud workspaces use the default key.</Trans>
							)}
						</p>
					</div>
					{routerQuery.isError && (
						<p className="text-xs text-muted-foreground">
							<Trans>Can't load your Paradev accounts right now.</Trans>
						</p>
					)}
				</>
			)}

			<AccountsTable
				agent={agent}
				accounts={accounts}
				isPending={quotaQuery.isPending}
				addOptions={
					agent === "agy"
						? [
								{
									label: t({ message: "API key" }),
									onSelect: () => setApiKeyOpen(true),
								},
							]
						: agent === "claude"
							? [
									{
										label: t({ message: "Claude subscription" }),
										onSelect: () => openAddAccount(),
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
						const { login } = account;
						return {
							onMakeDefault: () => void askMakeDefault(account),
							onReconnect: () => startReconnect(account),
							onSwitchSignIn: login ? () => openSwitchSignIn(login) : null,
							onRemove: () => setRemoveTarget(account),
							onRefresh: () => {
								if (login) refresh();
								void changeRouterAccount((client) =>
									client.refreshQuota.mutate({ id }),
								);
							},
							isSwitching: routerBusy || preparingDefault,
							isRefreshing: routerBusy || (login !== undefined && isRefreshing),
						};
					}
					return {
						onMakeDefault: () => void askMakeDefault(account),
						onReconnect: managedAgent ? () => openSwitchSignIn(account) : null,
						onSwitchSignIn: () => openSwitchSignIn(account),
						onRemove:
							account.selection !== null
								? () => setRemoveTarget(account)
								: null,
						onRefresh: refresh,
						isSwitching: setDefault.isPending || preparingDefault,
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
					if (removeTarget.selection === null || !managedAgent) return;
					removeAccount.mutate(
						{ agent: managedAgent, selection: removeTarget.selection },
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

			<MakeDefaultDialog
				prompt={makeDefault?.prompt ?? null}
				onCancel={() => setMakeDefault(null)}
				onConfirm={(restartRunning) => {
					if (!makeDefault) return;
					setMakeDefault(null);
					makeDefaultAccount(makeDefault.account, restartRunning);
				}}
			/>

			{hostUrl && agent === "codex" && (
				<ChatgptSignInDialog
					hostUrl={hostUrl}
					open={chatgptOpen}
					onOpenChange={(open) => {
						setChatgptOpen(open);
						if (!open) reconnect.cancel();
					}}
					onSignedIn={onChatgptSignedIn}
				/>
			)}
			{hostUrl && (
				<AddApiKeyDialog
					hostUrl={hostUrl}
					agent={agent}
					providerLabel={agent === "agy" ? "Gemini" : providerLabel}
					open={apiKeyOpen}
					onOpenChange={(open) => {
						setApiKeyOpen(open);
						if (!open) reconnect.cancel();
					}}
					onAdded={onRouterAccountAdded}
				/>
			)}

			{managedAgent && (
				<AddAccountDialog
					open={isDialogOpen}
					onOpenChange={(open) => {
						setIsDialogOpen(open);
						if (!open) {
							setSwitchTarget(null);
							reconnect.cancel();
						}
					}}
					agent={managedAgent}
					switchTarget={switchTarget}
					defaultName={addAccountName}
					hostUrl={hostUrl}
					onAccountAdded={() => {
						refresh();
						onRouterAccountAdded();
					}}
					cloudEnabled={cloudEnabled}
				/>
			)}
		</section>
	);
}
