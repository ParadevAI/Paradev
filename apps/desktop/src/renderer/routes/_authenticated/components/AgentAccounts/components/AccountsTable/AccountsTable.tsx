import {
	closestCenter,
	DndContext,
	type DragEndEvent,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	SortableContext,
	sortableKeyboardCoordinates,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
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
import type { AgentAccount } from "renderer/routes/_authenticated/utils/agentAccounts";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import type { QuotaAgent } from "../../utils/visibleQuotaAgents";
import { AccountRow, type AccountRowActions } from "./components/AccountRow";
import { SortableAccountRow } from "./components/SortableAccountRow";
import { useReorderAnnouncements } from "./hooks/useReorderAnnouncements";
import { quotaColumns } from "./utils/quotaColumns";
import { rowButton } from "./utils/rowButton";

export function AccountsTable({
	agent,
	accounts,
	isPending = false,
	addOptions,
	addDisabled = false,
	hideEmails = false,
	focusedAccountKey,
	actionsFor,
	showLocalTag = false,
	onReorder,
}: {
	/** Omit for a list that mixes agents. */
	agent?: QuotaAgent;
	accounts: AgentAccount[];
	isPending?: boolean;
	addOptions?: { label: string; onSelect: () => void }[];
	addDisabled?: boolean;
	hideEmails?: boolean;
	focusedAccountKey?: string;
	actionsFor?: (account: AgentAccount) => AccountRowActions | undefined;
	showLocalTag?: boolean;
	/** Rows can be dragged when this is set. It gets the accounts in their new order. */
	onReorder?: (accounts: AgentAccount[]) => Promise<unknown>;
}) {
	const { t } = useLingui();
	const isDark = useIsDarkTheme();
	const focusRef = useRef<HTMLDivElement>(null);
	const focusedOnce = useRef<string | null>(null);
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(
		() => new Set(focusedAccountKey ? [focusedAccountKey] : []),
	);
	const columns = quotaColumns(accounts);
	const savedOrder = accounts.map((account) => account.accountKey).join("\n");
	const [moved, setMoved] = useState<{
		from: string;
		keys: string[];
	} | null>(null);
	const ordered =
		moved?.from === savedOrder
			? moved.keys.flatMap(
					(key) => accounts.find((account) => account.accountKey === key) ?? [],
				)
			: accounts;
	const accessibility = useReorderAnnouncements(ordered, hideEmails);
	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);
	const sortable = !!onReorder && accounts.length > 1;
	const onDragEnd = ({ active, over }: DragEndEvent) => {
		if (!over || active.id === over.id) return;
		const from = ordered.findIndex((a) => a.accountKey === active.id);
		const to = ordered.findIndex((a) => a.accountKey === over.id);
		if (from === -1 || to === -1) return;
		const next = arrayMove(ordered, from, to);
		const pending = {
			from: savedOrder,
			keys: next.map((account) => account.accountKey),
		};
		setMoved(pending);
		const showSaved = () =>
			setMoved((current) => (current === pending ? null : current));
		void Promise.resolve(onReorder?.(next)).then(showSaved, showSaved);
	};
	const rows = ordered.map((account) => ({
		account,
		actions: actionsFor?.(account),
	}));
	const actionsWidth = rows.some(
		({ account, actions }) => rowButton(account, actions) !== null,
	)
		? "10rem"
		: "3.5rem";
	const gridTemplate = `minmax(13rem,1fr) repeat(${Math.max(columns.length, 1)}, 5.5rem) 4.5rem ${actionsWidth}`;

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
		<div className="overflow-x-auto rounded-lg border">
			<div className="flex items-center justify-between gap-3 border-b px-3 py-2">
				<span className="text-xs font-medium">
					{t({
						message: plural(accounts.length, {
							one: "# account",
							other: "# accounts",
						}),
					})}
				</span>
				{addOptions && (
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
				)}
			</div>

			{isPending ? (
				<div className="flex items-center gap-1.5 px-3 py-2.5 text-[11px] text-muted-foreground">
					<SpinningIcon icon={LuRefreshCw} className="size-3 animate-spin" />
					<Trans>Reading usage…</Trans>
				</div>
			) : accounts.length === 0 ? (
				<div className="px-3 py-2.5 text-[11px] text-muted-foreground">
					{agent ? (
						<Trans>
							No {QUOTA_AGENT_LABELS[agent]} logins on this host. Sign in and
							usage appears here.
						</Trans>
					) : (
						<Trans>
							No accounts on this host. Add one and usage appears here.
						</Trans>
					)}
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
									{column.position === undefined ? (
										<Trans>{label} used</Trans>
									) : (
										column.position === 0 && <Trans>Used</Trans>
									)}
								</span>
							);
						})}
						{columns.length === 0 && <span />}
						<span>
							<Trans>Resets</Trans>
						</span>
						<span />
					</div>
					<DndContext
						sensors={sensors}
						collisionDetection={closestCenter}
						onDragEnd={onDragEnd}
						accessibility={accessibility}
					>
						<SortableContext
							items={ordered.map((account) => account.accountKey)}
							strategy={verticalListSortingStrategy}
						>
							{rows.map(({ account, actions }) => {
								const focused = account.accountKey === focusedAccountKey;
								const Row = sortable ? SortableAccountRow : AccountRow;
								return (
									<Row
										key={account.accountKey}
										account={account}
										columns={columns}
										gridTemplate={gridTemplate}
										icon={getPresetIcon(account.agent, isDark)}
										expanded={expanded.has(account.accountKey)}
										onToggle={() => toggle(account.accountKey)}
										hideEmails={hideEmails}
										actions={actions}
										focusRef={focused ? focusRef : undefined}
										showLocalTag={showLocalTag}
									/>
								);
							})}
						</SortableContext>
					</DndContext>
				</>
			)}
		</div>
	);
}
