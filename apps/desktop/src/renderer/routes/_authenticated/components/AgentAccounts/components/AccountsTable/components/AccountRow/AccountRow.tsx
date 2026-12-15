import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import type { Ref } from "react";
import { LuCheck, LuChevronDown, LuEllipsis } from "react-icons/lu";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { useNow } from "renderer/hooks/useNow";
import {
	agentAccountName,
	routerAccountId,
} from "renderer/routes/_authenticated/utils/agentAccounts";
import {
	formatResetIn,
	formatResetLabel,
} from "renderer/utils/usage/formatResetIn";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import { bindingWindow, type QuotaColumn } from "../../utils/quotaColumns";
import { rowButton } from "../../utils/rowButton";
import { AccountDetails } from "./components/AccountDetails";
import { QuotaMeter } from "./components/QuotaMeter";

export interface AccountRowActions {
	onMakeDefault: () => void;
	onReconnect: (() => void) | null;
	onSwitchSignIn: (() => void) | null;
	onRemove: (() => void) | null;
	onRefresh: () => void;
	isSwitching: boolean;
	isRefreshing: boolean;
}

export function AccountRow({
	account,
	columns,
	gridTemplate,
	icon,
	expanded,
	onToggle,
	hideEmails,
	actions,
	focusRef,
	showLocalTag,
}: {
	account: UsageAccount;
	columns: QuotaColumn[];
	gridTemplate: string;
	icon: string | undefined;
	expanded: boolean;
	onToggle: () => void;
	/** Replaces account emails so screenshots do not retain identifying pixels. */
	hideEmails: boolean;
	actions?: AccountRowActions;
	focusRef?: Ref<HTMLDivElement>;
	showLocalTag: boolean;
}) {
	const { t } = useLingui();
	const now = useNow(60_000);
	const showsQuota =
		account.credentialKind !== "api_key" && account.status === "ok";
	const reset = showsQuota ? bindingWindow(account) : null;
	const button = rowButton(account, actions);
	const hidden = (text: string | null | undefined) =>
		hideEmails && text?.includes("@") === true;
	const name = agentAccountName(account) ?? QUOTA_AGENT_LABELS[account.agent];
	const subtitle = [
		account.plan,
		account.email && !hidden(account.label) ? account.label : null,
		routerAccountId(account) === null ? account.sourceLabel : null,
	].filter(Boolean);
	const statusLabel =
		account.credentialKind === "api_key"
			? t({ message: "Billed per token" })
			: account.status === "token_stale"
				? t({ message: "Refreshes on next run" })
				: account.status === "token_expired"
					? t({ message: "Sign-in expired" })
					: account.status === "signed_out"
						? t({ message: "Signed out" })
						: t({ message: "Usage unavailable" });

	return (
		<div
			ref={focusRef}
			tabIndex={-1}
			className={cn(
				"border-t outline-none first:border-t-0",
				account.isDefault && "bg-muted/40",
			)}
		>
			<div
				className="grid items-center gap-3 px-3 py-2"
				style={{ gridTemplateColumns: gridTemplate }}
			>
				<div className="flex min-w-0 items-center gap-2.5">
					<span className="flex size-7 shrink-0 items-center justify-center rounded-md border bg-muted/50">
						{icon && <img src={icon} alt="" className="size-4" />}
					</span>
					<div className="min-w-0">
						<div className="flex items-center gap-1.5">
							<span
								className={cn(
									"truncate text-xs font-medium",
									hidden(name) && "select-none blur-[5px]",
								)}
							>
								{hidden(name) ? <Trans>Email hidden</Trans> : name}
							</span>
							{account.isDefault && (
								<span
									className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-500/10 px-1 text-[9px] font-medium uppercase tracking-wide text-emerald-600 dark:text-emerald-400"
									title={t({
										message:
											"New agent launches use this account. Relaunch a running agent to switch it.",
									})}
								>
									<LuCheck className="size-2.5" strokeWidth={3} />
									<Trans>Default</Trans>
								</span>
							)}
							{showLocalTag && (
								<span
									className="shrink-0 rounded bg-muted px-1 text-[9px] font-medium uppercase tracking-wide text-muted-foreground"
									title={
										routerAccountId(account)
											? undefined
											: t({
													message:
														"Signed in on this machine only. Add the account to use it in cloud workspaces.",
												})
									}
								>
									{routerAccountId(account) ? (
										<Trans>Managed</Trans>
									) : (
										<Trans>Local</Trans>
									)}
								</span>
							)}
							{account.credentialKind === "api_key" && (
								<span className="shrink-0 rounded bg-muted px-1 text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
									<Trans>API</Trans>
								</span>
							)}
						</div>
						<div className="truncate text-[10px] text-muted-foreground">
							{subtitle.join(" · ")}
						</div>
					</div>
				</div>

				{showsQuota && columns.length > 0 ? (
					<>
						{columns.map((column) => {
							const window = account.windows.find(
								(candidate) => candidate.id === column.id,
							);
							return (
								<div key={column.id}>
									{window ? (
										<QuotaMeter usedPercent={window.usedPercent} />
									) : (
										<span className="text-[11px] text-muted-foreground">—</span>
									)}
								</div>
							);
						})}
						<span
							className="truncate text-[11px] text-muted-foreground tabular-nums"
							title={
								reset?.resetsAt
									? formatResetLabel(reset.resetsAt, now)
									: undefined
							}
						>
							{reset?.resetsAt ? formatResetIn(reset.resetsAt, now) : ""}
						</span>
					</>
				) : (
					<div
						className={cn(
							"truncate text-[11px]",
							account.status === "token_expired" ||
								account.status === "signed_out"
								? "text-amber-500"
								: "text-muted-foreground",
						)}
						style={{ gridColumn: `span ${Math.max(columns.length, 1) + 1}` }}
					>
						{statusLabel}
					</div>
				)}

				<div className="flex items-center justify-end gap-1">
					{actions && button === "make-default" && (
						<Button
							variant="outline"
							size="sm"
							className="h-6 min-w-0 px-2 text-[11px]"
							disabled={actions.isSwitching}
							onClick={actions.onMakeDefault}
						>
							<span className="truncate">
								<Trans>Make default</Trans>
							</span>
						</Button>
					)}
					{actions?.onReconnect && button === "reconnect" && (
						<Button
							variant="outline"
							size="sm"
							className="h-6 min-w-0 px-2 text-[11px]"
							disabled={actions.isSwitching}
							onClick={actions.onReconnect}
						>
							<span className="truncate">
								<Trans>Reconnect</Trans>
							</span>
						</Button>
					)}
					{actions && (
						<DropdownMenu modal={false}>
							<DropdownMenuTrigger asChild>
								<Button
									variant="ghost"
									size="icon"
									className="size-6 text-muted-foreground"
									aria-label={t({ message: "Account actions" })}
								>
									<LuEllipsis className="size-3.5" />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end">
								<DropdownMenuItem
									disabled={actions.isRefreshing}
									onClick={actions.onRefresh}
								>
									<Trans>Refresh usage</Trans>
								</DropdownMenuItem>
								{actions.onSwitchSignIn && button !== "reconnect" && (
									<DropdownMenuItem onClick={actions.onSwitchSignIn}>
										<Trans>Switch sign-in…</Trans>
									</DropdownMenuItem>
								)}
								{actions.onRemove && (
									<DropdownMenuItem
										variant="destructive"
										onClick={actions.onRemove}
									>
										<Trans>Remove…</Trans>
									</DropdownMenuItem>
								)}
							</DropdownMenuContent>
						</DropdownMenu>
					)}
					<Button
						variant="ghost"
						size="icon"
						className={cn("size-6", expanded && "bg-muted")}
						aria-expanded={expanded}
						aria-label={t({ message: "Show details" })}
						onClick={onToggle}
					>
						<LuChevronDown
							className={cn("size-3.5", expanded && "rotate-180")}
						/>
					</Button>
				</div>
			</div>
			{expanded && <AccountDetails account={account} />}
		</div>
	);
}
