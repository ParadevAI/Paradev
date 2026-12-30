import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n } from "@superset/i18n";
import { toast } from "@superset/ui/sonner";
import { LuCheck, LuCopy, LuExternalLink } from "react-icons/lu";
import { QuotaWindowRow } from "renderer/components/QuotaWindowRow";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";
import { API_BILLING_LINKS } from "renderer/routes/_authenticated/components/AgentAccounts/utils/apiBilling";
import { switchSignInCommand } from "renderer/routes/_authenticated/components/AgentAccounts/utils/switchSignInCommand";
import type {
	ManagedAgent,
	QuotaAgent,
} from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import { isManagedAgent } from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import { routerAccountId } from "renderer/routes/_authenticated/utils/agentAccounts";

/** Re-auth command for agents whose logins Superset only reads. */
const READ_ONLY_LOGIN_COMMANDS: Record<
	Exclude<QuotaAgent, ManagedAgent>,
	string
> = {
	grok: "grok login",
	agy: "agy",
	opencode: "opencode auth login",
};

function creditsLine(account: UsageAccount): string | null {
	if (account.creditsBalance !== null) {
		const balance = account.creditsBalance.toFixed(2);
		return i18n._(
			msg({
				message: `$${balance} credits`,
			}),
		);
	}
	if (account.extraUsage) {
		const used = (account.extraUsage.usedCents / 100).toFixed(2);
		const limit = (account.extraUsage.limitCents / 100).toFixed(2);
		return i18n._(
			msg({
				message: `extra $${used} of $${limit}`,
			}),
		);
	}
	return null;
}

export function AccountDetails({ account }: { account: UsageAccount }) {
	const { t } = useLingui();
	const credits = creditsLine(account);
	const { copyToClipboard, copied } = useCopyToClipboard();
	const expiredCommand =
		account.status === "token_expired" && !account.localSetupToken
			? isManagedAgent(account.agent)
				? switchSignInCommand(account as UsageAccount & { agent: ManagedAgent })
				: READ_ONLY_LOGIN_COMMANDS[account.agent]
			: null;
	return (
		<div className="flex flex-col gap-2 px-3 pt-1 pb-3 pl-12">
			{account.credentialKind === "api_key" ? (
				<div className="flex items-center gap-2 text-[11px] text-muted-foreground">
					<span className="truncate">
						<Trans>Billed per token.</Trans>
					</span>
					{isManagedAgent(account.agent) && (
						<a
							href={API_BILLING_LINKS[account.agent].usage}
							target="_blank"
							rel="noopener noreferrer"
							className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap hover:text-foreground hover:underline"
						>
							<Trans>View usage</Trans>
							<LuExternalLink className="size-2.5" />
						</a>
					)}
				</div>
			) : account.status === "ok" ? (
				<div className="flex flex-col gap-1.5">
					{account.windows.map((window) => (
						<QuotaWindowRow key={window.id} window={window} />
					))}
				</div>
			) : account.status === "token_stale" ? (
				<div className="text-[11px] text-muted-foreground">
					{account.agent === "opencode" ? (
						<Trans>Refreshes when OpenCode next runs.</Trans>
					) : account.agent === "grok" ? (
						<Trans>Refreshes when Grok next runs.</Trans>
					) : (
						<Trans>Refreshes when Claude Code next runs.</Trans>
					)}
				</div>
			) : expiredCommand !== null ? (
				<div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px] text-muted-foreground">
					<span>
						<Trans>Sign-in expired. Run</Trans>
					</span>
					<button
						type="button"
						className="inline-flex max-w-full items-center gap-1 rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground hover:bg-muted/70"
						title={expiredCommand}
						onClick={() =>
							copyToClipboard(expiredCommand).catch(() =>
								toast.error(
									t({
										message: "Copy failed",
									}),
									{ description: expiredCommand },
								),
							)
						}
					>
						<span className="min-w-0 truncate">{expiredCommand}</span>
						{copied ? (
							<LuCheck className="size-2.5 shrink-0 text-green-500" />
						) : (
							<LuCopy className="size-2.5 shrink-0" />
						)}
					</button>
					<span>
						<Trans>in a terminal on this host.</Trans>
					</span>
				</div>
			) : (
				<div className="text-[11px] text-muted-foreground">
					{account.localSetupToken && account.status === "token_expired" ? (
						<Trans>Sign-in expired</Trans>
					) : (
						(account.statusDetail ?? <Trans>Usage unavailable.</Trans>)
					)}
				</div>
			)}
			{credits && (
				<span className="text-[10px] text-muted-foreground tabular-nums">
					{credits}
				</span>
			)}
			{routerAccountId(account) !== null && (
				<span className="font-mono text-[10px] text-muted-foreground">
					{account.sourceLabel}
				</span>
			)}
		</div>
	);
}
