import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LuRefreshCw } from "react-icons/lu";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import type { QuotaAgent } from "../../utils/visibleQuotaAgents";
import { AccountRow, type AccountRowActions } from "./components/AccountRow";
import { quotaColumns } from "./utils/quotaColumns";

export function AccountsTable({
	agent,
	accounts,
	isPending = false,
	onAdd,
	addOptions,
	addDisabled = false,
	hideEmails,
	focusedAccountKey,
	actionsFor,
	showLocalTag = false,
}: {
	agent: QuotaAgent;
	accounts: UsageAccount[];
	isPending?: boolean;
	onAdd?: () => void;
	/** Shown as a menu on the add button instead of onAdd. */
	addOptions?: { label: string; onSelect: () => void }[];
	addDisabled?: boolean;
	hideEmails: boolean;
	focusedAccountKey?: string;
	actionsFor?: (account: UsageAccount) => AccountRowActions;
	showLocalTag?: boolean;
}) {
	const { t } = useLingui();
	const isDark = useIsDarkTheme();
	const icon = getPresetIcon(agent, isDark);
	const focusRef = useRef<HTMLDivElement>(null);
	const focusedOnce = useRef<string | null>(null);
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(
		() => new Set(focusedAccountKey ? [focusedAccountKey] : []),
	);
	const columns = quotaColumns(accounts);
	const rows = accounts.map((account) => ({
		account,
		actions: actionsFor?.(account),
	}));
	const gridTemplate = `minmax(0,1fr) repeat(${Math.max(columns.length, 1)}, 5.5rem) 4.5rem 3.5rem`;

	useEffect(() => {
		if (!focusedAccountKey || focusedOnce.current === focusedAccountKey) return;
		if (!focusRef.current) return;
		focusRef.current.scrollIntoView({ block: "center" });
		focusRef.current.focus({ preventScroll: true });
		focusedOnce.current = focusedAccountKey;
		setExpanded((current) => new Set(current).add(focusedAccountKey));
	});

	const toggle = (accountKey: string) =>
		setExpanded((current) => {
			const next = new Set(current);
			if (!next.delete(accountKey)) next.add(accountKey);
			return next;
		});

	return (
		<div className="overflow-hidden rounded-lg border">
			<div className="flex items-center justify-between gap-3 border-b px-3 py-2">
				<span className="text-xs font-medium">
					{t({
						message: plural(accounts.length, {
							one: "# account",
							other: "# accounts",
						}),
					})}
				</span>
				{addOptions ? (
					<DropdownMenu modal={false}>
						<DropdownMenuTrigger asChild>
							<Button
								variant="ghost"
								size="icon"
								className="size-6"
								disabled={addDisabled}
								aria-label={t({ message: "Add account" })}
							>
								<Plus className="size-3.5" />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							{addOptions.map((option) => (
								<DropdownMenuItem key={option.label} onClick={option.onSelect}>
									{option.label}
								</DropdownMenuItem>
							))}
						</DropdownMenuContent>
					</DropdownMenu>
				) : (
					onAdd && (
						<Button
							variant="ghost"
							size="icon"
							className="size-6"
							disabled={addDisabled}
							aria-label={t({ message: "Add account" })}
							onClick={onAdd}
						>
							<Plus className="size-3.5" />
						</Button>
					)
				)}
			</div>

			{isPending ? (
				<div className="flex items-center gap-1.5 px-3 py-2.5 text-[11px] text-muted-foreground">
					<SpinningIcon icon={LuRefreshCw} className="size-3 animate-spin" />
					<Trans>Reading usage…</Trans>
				</div>
			) : accounts.length === 0 ? (
				<div className="px-3 py-2.5 text-[11px] text-muted-foreground">
					<Trans>
						No {QUOTA_AGENT_LABELS[agent]} logins on this host. Sign in and
						usage appears here.
					</Trans>
				</div>
			) : (
				<>
					<div
						className="grid items-center gap-3 border-b px-3 py-1.5 text-[10px] text-muted-foreground"
						style={{ gridTemplateColumns: gridTemplate }}
					>
						<span className="pl-[38px]">
							<Trans>Account</Trans>
						</span>
						{columns.map((column) => {
							const label = column.label;
							return (
								<span key={column.id} className="truncate">
									<Trans>{label} left</Trans>
								</span>
							);
						})}
						{columns.length === 0 && <span />}
						<span>
							<Trans>Resets</Trans>
						</span>
						<span />
					</div>
					{rows.map(({ account, actions }) => {
						const focused = account.accountKey === focusedAccountKey;
						return (
							<AccountRow
								key={account.accountKey}
								account={account}
								columns={columns}
								gridTemplate={gridTemplate}
								icon={icon}
								expanded={expanded.has(account.accountKey)}
								onToggle={() => toggle(account.accountKey)}
								hideEmails={hideEmails}
								actions={actions}
								focused={focused}
								focusRef={focused ? focusRef : undefined}
								showLocalTag={showLocalTag}
							/>
						);
					})}
				</>
			)}
		</div>
	);
}
