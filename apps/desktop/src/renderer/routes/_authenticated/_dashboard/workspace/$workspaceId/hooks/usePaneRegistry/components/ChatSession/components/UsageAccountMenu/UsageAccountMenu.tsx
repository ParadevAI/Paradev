import { Trans, useLingui } from "@lingui/react/macro";
import { formatPercent } from "@superset/i18n/format";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import { useRouter } from "@tanstack/react-router";
import { ArrowUpRight, Check, ChevronDown, UserRound } from "lucide-react";
import type { ReactElement } from "react";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import type { TerminalAgentBinding } from "renderer/hooks/host-service/useTerminalAgentBindings";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useSetDefaultUsageAccount } from "renderer/routes/_authenticated/components/AgentAccounts/hooks/useSetDefaultUsageAccount";
import {
	MENU_PANEL_CLASS,
	MENU_ROW_CLASS,
	PILL_CHEVRON_CLASS,
	PILL_TRIGGER_CLASS,
} from "renderer/routes/_authenticated/components/AgentComposer/constants";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import {
	type AgentAccount,
	agentAccountName,
	routedRouterAccount,
	routerAccountId,
	sessionAgentAccount,
} from "renderer/routes/_authenticated/utils/agentAccounts";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";

export type SwitchableAgent = "claude" | "codex";
export type SwitchAccount = (
	setAccount: () => Promise<unknown>,
	options?: { stoppedByLimit?: boolean },
) => Promise<void>;

export type AccountSwitch = {
	/** Which agent's logins the host can switch between. */
	agent: SwitchableAgent;
	hostUrl?: string | null | undefined;
	/** The chat's workspace, so the account settings open on the chat's host. */
	workspaceId?: string | undefined;
	sessionAccount?: TerminalAgentBinding["account"];
	onSwitch?: SwitchAccount | undefined;
};
type MenuAlign = "start" | "end";

/** The window nearest to full, which is the one that bites first. */
function tightest(account: UsageAccount) {
	return account.windows.reduce<UsageAccount["windows"][number] | null>(
		(best, candidate) =>
			best === null || candidate.usedPercent > best.usedPercent
				? candidate
				: best,
		null,
	);
}

function isSignedOut(account: UsageAccount): boolean {
	return account.status === "signed_out" || account.status === "token_expired";
}

/** Names the login the chat runs on and moves the chat to another one the host knows. */
export function UsageAccountMenu({
	agent,
	hostUrl,
	workspaceId,
	sessionAccount,
	onSwitch,
	align = "end",
	trigger,
}: AccountSwitch & {
	align?: MenuAlign;
	/** Replaces the pill that names the current login. */
	trigger?: ReactElement;
}) {
	const { t } = useLingui();
	const router = useRouter({ warn: false });
	const { accountsFor, quotaQuery, routerQuery } = useAgentAccounts(
		hostUrl ?? null,
	);
	const setDefault = useSetDefaultUsageAccount(hostUrl ?? null);
	const accounts = accountsFor(agent);
	const localDefault =
		routerQuery.data?.localDefaultAgents?.includes(agent) ?? false;
	const routedId = routedRouterAccount(
		agent,
		routerQuery.data?.accounts ?? [],
		localDefault,
	)?.id;
	const routed = accounts.find(
		(account) =>
			routedId !== undefined && routerAccountId(account) === routedId,
	);
	const current =
		routed ?? sessionAgentAccount(accounts, sessionAccount, quotaQuery.data);
	const rowName = (account: UsageAccount) =>
		agentAccountName(account) ?? QUOTA_AGENT_LABELS[agent];
	const name = routed
		? rowName(routed)
		: (sessionAccount?.email ?? (current ? agentAccountName(current) : null));
	const originLabel = (account: UsageAccount) => {
		const shared = accounts.some(
			(other) => other !== account && rowName(other) === rowName(account),
		);
		if (routerAccountId(account) !== null)
			return shared ? t({ message: "Managed" }) : undefined;
		return shared || !account.email ? account.sourceLabel : undefined;
	};
	const openAccountSettings = () =>
		void router?.navigate({
			to: "/settings/agents",
			search: workspaceId ? { workspaceId } : {},
		});
	const makeDefault = async (account: AgentAccount) => {
		const id = routerAccountId(account);
		if (id === null) {
			await setDefault.mutateAsync({ agent, selection: account.selection });
			return;
		}
		if (!hostUrl) throw new Error("No host connection.");
		await getHostServiceClientByUrl(hostUrl).agentRouter.setDefault.mutate({
			id,
		});
		await routerQuery.invalidate();
	};
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				{trigger ?? (
					<button
						aria-label={t({ message: "Switch account" })}
						className={cn(PILL_TRIGGER_CLASS, "group max-w-56")}
						title={name ?? undefined}
						type="button"
					>
						<UserRound className="size-3.5 shrink-0" />
						<span className="truncate">{name ?? <Trans>Account</Trans>}</span>
						<ChevronDown className={PILL_CHEVRON_CLASS} />
					</button>
				)}
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align={align}
				className={cn(MENU_PANEL_CLASS, "w-[280px] p-1")}
				side="top"
			>
				{accounts.length > 1 && (
					<DropdownMenuLabel className="px-2 py-1.5 font-normal text-[11px] text-muted-foreground">
						<Trans>Continue this chat on another login</Trans>
					</DropdownMenuLabel>
				)}
				{accounts.map((account) => {
					const isCurrent = account === current;
					const signedOut = isSignedOut(account);
					const window = tightest(account);
					return (
						<DropdownMenuItem
							className={cn(MENU_ROW_CLASS, "h-auto items-center py-1.5")}
							disabled={
								isCurrent || signedOut || setDefault.isPending || !onSwitch
							}
							key={account.accountKey}
							onSelect={() => {
								void onSwitch?.(() => makeDefault(account));
							}}
						>
							<span className="flex size-3.5 shrink-0 items-center justify-center">
								{isCurrent && <Check className="size-3.5" />}
							</span>
							<span className="min-w-0 flex-1">
								<span className="block truncate">{rowName(account)}</span>
								<span className="block truncate text-[11px] text-muted-foreground">
									{signedOut
										? t({ message: "Signed out" })
										: [
												account.plan,
												originLabel(account),
												window
													? t({
															message: `${window.label} · ${formatPercent(Math.min(window.usedPercent, 100) / 100)} used`,
														})
													: undefined,
											]
												.filter(Boolean)
												.join(" · ")}
								</span>
							</span>
						</DropdownMenuItem>
					);
				})}
				{accounts.length > 0 && <DropdownMenuSeparator />}
				<DropdownMenuItem
					className={MENU_ROW_CLASS}
					onSelect={openAccountSettings}
				>
					<ArrowUpRight className="size-3.5" />
					{accounts.length > 1 ? (
						<Trans>Manage accounts</Trans>
					) : (
						<Trans>Add an account in settings</Trans>
					)}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
