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
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { LuRotateCw } from "react-icons/lu";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import type { AgentAccount } from "renderer/routes/_authenticated/utils/agentAccounts";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import type { QuotaAgent } from "../../utils/visibleQuotaAgents";
import { AccountRow, type AccountRowActions } from "./components/AccountRow";
import { AccountsSkeleton } from "./components/AccountsSkeleton";
import { SortableAccountRow } from "./components/SortableAccountRow";
import { useReorderAnnouncements } from "./hooks/useReorderAnnouncements";
import { quotaColumns } from "./utils/quotaColumns";
import { rowButton } from "./utils/rowButton";

export function AccountsTable({
	agent,
	accounts,
	unorderedAccounts = [],
	isPending = false,
	loadFailed = false,
	reorderDisabled = false,
	hideEmails = false,
	focusedAccountKey,
	actionsFor,
	showLocalTag = false,
	onReorder,
	runningAgents,
	toolbar,
}: {
	/** Omit for a list that mixes agents. */
	agent?: QuotaAgent;
	accounts: AgentAccount[];
	unorderedAccounts?: AgentAccount[];
	isPending?: boolean;
	loadFailed?: boolean;
	reorderDisabled?: boolean;
	hideEmails?: boolean;
	focusedAccountKey?: string;
	actionsFor?: (account: AgentAccount) => AccountRowActions | undefined;
	showLocalTag?: boolean;
	/** Rows can be dragged when this is set. It gets the accounts in their new order. */
	onReorder?: (accounts: AgentAccount[]) => Promise<unknown>;
	runningAgents?: { count: number; onRestart: () => void };
	toolbar?: ReactNode;
}) {
	const { t } = useLingui();
	const isDark = useIsDarkTheme();
	const focusRef = useRef<HTMLDivElement>(null);
	const focusedOnce = useRef<string | null>(null);
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(
		() => new Set(focusedAccountKey ? [focusedAccountKey] : []),
	);
	const columns = quotaColumns([...accounts, ...unorderedAccounts]);
	const total = accounts.length + unorderedAccounts.length;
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
	const showHandles = (!!onReorder || reorderDisabled) && accounts.length > 1;
	const loading = isPending && total === 0;
	const runningCount = runningAgents?.count ?? 0;
	const onDragEnd = ({ active, over }: DragEndEvent) => {
		if (!onReorder || reorderDisabled || !over || active.id === over.id) return;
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
		void Promise.resolve(onReorder(next)).then(showSaved, showSaved);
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
	const priority = agent === undefined;
	const firstUnlabeled = columns.find((column) => !column.label);
	const windowCount = Math.max(columns.length, 1);
	const gridTemplate = priority
		? `minmax(9rem,1fr) repeat(${windowCount},clamp(2.75rem,12cqi,5.5rem)) clamp(2.5rem,10cqi,4.5rem) ${actionsWidth}`
		: `minmax(13rem,1fr) repeat(${windowCount},5.5rem) 4.5rem ${actionsWidth}`;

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
		<div
			aria-busy={loading}
			className={
				priority ? "@container/priority" : "overflow-x-auto rounded-lg border"
			}
		>
			<div
				className={cn(
					"flex items-center justify-between gap-3 py-2",
					priority ? "flex-wrap" : "border-b px-3",
				)}
			>
				<span className="text-xs font-medium">
					{loading ? (
						<>
							<output className="sr-only">
								<Trans>Reading usage…</Trans>
							</output>
							<span
								aria-hidden="true"
								className="block h-2.5 w-16 rounded bg-muted"
							/>
						</>
					) : (
						t({
							message: plural(accounts.length + unorderedAccounts.length, {
								one: "# account",
								other: "# accounts",
							}),
						})
					)}
				</span>
				<div className="ml-auto flex min-h-6 flex-wrap items-center justify-end gap-1">
					{runningAgents && runningCount > 0 && (
						<Button
							variant="ghost"
							size="sm"
							className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground"
							onClick={runningAgents.onRestart}
						>
							<LuRotateCw className="size-3" />
							{t({
								message: plural(runningCount, {
									one: "Restart # running agent",
									other: "Restart # running agents",
								}),
							})}
						</Button>
					)}
					{!loading && toolbar}
				</div>
			</div>

			<div
				className={priority ? "overflow-x-auto rounded-lg border" : undefined}
			>
				{loading ? (
					<AccountsSkeleton />
				) : total === 0 && loadFailed ? null : total === 0 ? (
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
							className={cn(
								"grid items-center gap-3 px-3 py-1.5 text-[10px] text-muted-foreground @max-[36rem]/priority:gap-1 @max-[36rem]/priority:px-1.5",
								!priority && "border-b",
							)}
							style={{ gridTemplateColumns: gridTemplate }}
						>
							<span
								className={
									showHandles
										? "pl-[54px] @max-[36rem]/priority:pl-[44px]"
										: "pl-[38px] @max-[36rem]/priority:pl-6"
								}
							>
								<Trans>Account</Trans>
							</span>
							{columns.map((column) => {
								const label = column.label;
								return (
									<span
										key={column.id}
										className="truncate"
										title={label || undefined}
									>
										{label ? (
											<Trans>{label} used</Trans>
										) : (
											column === firstUnlabeled && <Trans>Used</Trans>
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
								disabled={reorderDisabled}
								items={ordered.map((account) => account.accountKey)}
								strategy={verticalListSortingStrategy}
							>
								{rows.map(({ account, actions }) => {
									const focused = account.accountKey === focusedAccountKey;
									const Row = showHandles ? SortableAccountRow : AccountRow;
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
											priority={priority}
										/>
									);
								})}
							</SortableContext>
						</DndContext>
						{unorderedAccounts.map((account) => (
							<AccountRow
								key={account.accountKey}
								account={account}
								columns={columns}
								gridTemplate={gridTemplate}
								icon={getPresetIcon(account.agent, isDark)}
								expanded={expanded.has(account.accountKey)}
								onToggle={() => toggle(account.accountKey)}
								hideEmails={hideEmails}
								focusRef={
									account.accountKey === focusedAccountKey
										? focusRef
										: undefined
								}
								showLocalTag={showLocalTag}
								priority={priority}
								alignWithDragHandle={showHandles}
							/>
						))}
					</>
				)}
			</div>
		</div>
	);
}
