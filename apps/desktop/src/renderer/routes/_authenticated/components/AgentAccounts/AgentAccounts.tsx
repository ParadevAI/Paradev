import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { type ReactNode, useCallback, useState } from "react";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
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
import { useAgentAccountRows } from "./hooks/useAgentAccountRows";
import { useRemoveUsageAccount } from "./hooks/useRemoveUsageAccount";
import { useRestartAgentSessions } from "./hooks/useRestartAgentSessions";
import { useSetDefaultUsageAccount } from "./hooks/useSetDefaultUsageAccount";
import { routerAccountId } from "./utils/routerUsageAccounts";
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
		useAgentAccountRows(hostUrl);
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
			if (managedAgent)
				candidateCount = await countRestartCandidates(managedAgent);
		} catch {
			// Fall through to the plain toast.
		}
		if (candidateCount > 0) {
			setRestartPrompt({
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
		if (!managedAgent) return;
		setDefault.mutate(
			{ agent: managedAgent, selection: account.selection },
			{
				onSuccess: () => {
					void routerQuery.invalidate();
					void handleDefaultSwitched(account.email ?? account.sourceLabel);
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

	const invalidateRouter = routerQuery.invalidate;
	const onChatgptSignedIn = useCallback(() => {
		setChatgptOpen(false);
		toast.success(t({ message: "ChatGPT account added." }));
		void invalidateRouter();
	}, [invalidateRouter, t]);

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

			<RestartSessionsDialog
				prompt={restartPrompt}
				onDecline={() => {
					if (!restartPrompt) return;
					const { accountLabel } = restartPrompt;
					setRestartPrompt(null);
					showMadeDefaultToast(accountLabel);
				}}
				onConfirm={() => {
					if (!restartPrompt || !managedAgent) return;
					const { accountLabel } = restartPrompt;
					setRestartPrompt(null);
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
				}}
			/>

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
					providerLabel={agent === "agy" ? "Gemini" : providerLabel}
					open={apiKeyOpen}
					onOpenChange={setApiKeyOpen}
					onAdded={() => void routerQuery.invalidate()}
				/>
			)}

			{managedAgent && (
				<AddAccountDialog
					open={isDialogOpen}
					onOpenChange={(open) => {
						setIsDialogOpen(open);
						if (!open) setSwitchTarget(null);
					}}
					agent={managedAgent}
					switchTarget={switchTarget}
					hostUrl={hostUrl}
					onAccountAdded={refresh}
					cloudEnabled={cloudEnabled}
				/>
			)}
		</section>
	);
}
