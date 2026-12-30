import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import type { HTMLAttributes, Ref } from "react";
import { LuChevronDown, LuEllipsis, LuGripVertical } from "react-icons/lu";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { useNow } from "renderer/hooks/useNow";
import { isManagedAgent } from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import {
	agentAccountName,
	routerAccountId,
} from "renderer/routes/_authenticated/utils/agentAccounts";
import {
	formatResetIn,
	formatResetLabel,
} from "renderer/utils/usage/formatResetIn";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import {
	bindingWindow,
	type QuotaColumn,
	shortWindowLabel,
} from "../../utils/quotaColumns";
import { rowButton } from "../../utils/rowButton";
import { AccountDetails } from "./components/AccountDetails";
import { QuotaMeter } from "./components/QuotaMeter";

export interface AccountRowActions {
	onReconnect: (() => void) | null;
	onSwitchSignIn: (() => void) | null;
	onRename: (() => void) | null;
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
	priority = false,
	alignWithDragHandle = false,
	dragHandle,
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
	priority?: boolean;
	alignWithDragHandle?: boolean;
	/** Present when the row can be dragged to a new place in the order. */
	dragHandle?: HTMLAttributes<HTMLButtonElement>;
}) {
	const { t } = useLingui();
	const now = useNow(60_000);
	const hasDetails =
		account.credentialKind !== "api_key" || isManagedAgent(account.agent);
	const showsQuota =
		account.credentialKind !== "api_key" && account.status === "ok";
	const reset = showsQuota ? bindingWindow(account) : null;
	const button = rowButton(account, actions);
	const hidden = (text: string | null | undefined) =>
		hideEmails && text?.includes("@") === true;
	const name = agentAccountName(account) ?? QUOTA_AGENT_LABELS[account.agent];
	const managed = routerAccountId(account) !== null;
	const subtitle = [
		account.plan,
		account.email && !hidden(account.label) ? account.label : null,
		managed ? null : account.sourceLabel,
	]
		.filter(Boolean)
		.join(" · ");
	const tag = showLocalTag && (
		<span
			className={
				priority
					? "shrink-0 rounded bg-foreground/10 px-1 text-[9px] font-medium leading-[13px] text-foreground/85"
					: "shrink-0 rounded bg-muted px-1 text-[9px] font-medium uppercase tracking-wide text-muted-foreground"
			}
			title={
				managed || !isManagedAgent(account.agent)
					? undefined
					: t({
							message:
								"Signed in on this machine only. Add the account to use it in cloud workspaces.",
						})
			}
		>
			{managed ? <Trans>Managed</Trans> : <Trans>Local</Trans>}
		</span>
	);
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
			className="border-t outline-none first:border-t-0"
		>
			<div
				className="grid items-center gap-3 px-3 py-2 @max-[36rem]/priority:gap-1 @max-[36rem]/priority:px-1.5"
				style={{ gridTemplateColumns: gridTemplate }}
			>
				<div className="flex min-w-0 items-center gap-2.5 @max-[36rem]/priority:gap-1">
					{dragHandle && (
						<button
							type="button"
							{...dragHandle}
							disabled={dragHandle["aria-disabled"] === true}
							aria-label={t({ message: `Move ${name} in the order` })}
							className="-ml-1.5 -mr-1 @max-[36rem]/priority:mx-0 flex h-7 w-4 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground/50 outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-60"
						>
							<LuGripVertical className="size-3.5" />
						</button>
					)}
					{!dragHandle && alignWithDragHandle && (
						<span
							aria-hidden
							className="-ml-1.5 -mr-1 @max-[36rem]/priority:mx-0 w-4 shrink-0"
						/>
					)}
					<span className="flex size-7 shrink-0 items-center justify-center rounded-md border bg-muted/50 @max-[36rem]/priority:size-5">
						{icon && <img src={icon} alt="" className="size-4" />}
					</span>
					<div className="min-w-0">
						<div className="flex items-center gap-1.5">
							<span
								title={priority && !hidden(name) ? name : undefined}
								className={cn(
									"truncate text-xs font-medium",
									hidden(name) && "select-none blur-[5px]",
								)}
							>
								{hidden(name) ? <Trans>Email hidden</Trans> : name}
							</span>
							{!priority && tag}
							{account.credentialKind === "api_key" && (
								<span className="shrink-0 rounded bg-muted px-1 text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
									<Trans>API</Trans>
								</span>
							)}
						</div>
						<div className="flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground">
							{subtitle && (
								<span
									className="truncate"
									title={priority && !hidden(subtitle) ? subtitle : undefined}
								>
									{subtitle}
								</span>
							)}
							{priority && tag}
						</div>
					</div>
				</div>

				{showsQuota && columns.length > 0 ? (
					<>
						{columns.map((column) => {
							const window =
								column.position === undefined
									? account.windows.find(
											(candidate) => candidate.id === column.id,
										)
									: account.windows[column.position];
							return (
								<div key={column.id}>
									{window && !column.label && (
										<div
											className="truncate text-[9px] leading-tight text-muted-foreground"
											title={window.label}
										>
											{shortWindowLabel(window)}
										</div>
									)}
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
							{reset?.resetsAt
								? formatResetIn(reset.resetsAt, now)
								: priority
									? "—"
									: ""}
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
								{actions.onRename && (
									<DropdownMenuItem onClick={actions.onRename}>
										<Trans>Rename…</Trans>
									</DropdownMenuItem>
								)}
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
					{hasDetails && (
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
					)}
				</div>
			</div>
			{expanded && hasDetails && <AccountDetails account={account} />}
		</div>
	);
}
