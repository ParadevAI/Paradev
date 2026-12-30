import { Trans } from "@lingui/react/macro";
import { LuChevronRight } from "react-icons/lu";
import { QuotaWindowRow } from "renderer/components/QuotaWindowRow";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { routerAccountId } from "renderer/routes/_authenticated/utils/agentAccounts";
import { isModelScopedWindow } from "renderer/routes/_authenticated/utils/isModelScopedWindow";
import type { PdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";

const WINDOW_ROW_CLASS = "grid-cols-[minmax(0,6.5rem)_1fr_2.5rem_4.5rem] gap-2";
const TAG_CLASS =
	"shrink-0 rounded px-1.5 py-0.5 text-[9px] font-medium uppercase leading-none tracking-wide";

export function RailUsageAccount({
	account,
	name,
	showDefault,
	onOpen,
}: {
	account: UsageAccount | PdevUsageAccount;
	name: string | null;
	showDefault: boolean;
	onOpen: () => void;
}) {
	const isDefault = showDefault && "isDefault" in account && account.isDefault;
	const isManaged =
		showDefault && "isDefault" in account && routerAccountId(account) !== null;
	const windows = [
		...account.windows.filter((window) => !isModelScopedWindow(window)),
		...account.windows.filter(isModelScopedWindow),
	];

	return (
		<button
			type="button"
			onClick={onOpen}
			className="group/account block w-full rounded-md px-2 py-2 text-left outline-none hover:bg-accent/50 focus-visible:bg-accent/50"
		>
			{(name || account.plan || isDefault || isManaged) && (
				<div className="mb-1.5 flex items-center gap-1.5">
					{name && (
						<span className="truncate text-[12px] font-medium">{name}</span>
					)}
					{isDefault && (
						<span
							className={`${TAG_CLASS} bg-emerald-500/15 text-emerald-600 dark:text-emerald-400`}
						>
							<Trans>Default</Trans>
						</span>
					)}
					<span className="ml-auto flex items-center gap-1">
						{isManaged && (
							<span className={`${TAG_CLASS} bg-muted text-muted-foreground`}>
								<Trans>Managed</Trans>
							</span>
						)}
						{account.plan && (
							<span className={`${TAG_CLASS} bg-muted text-muted-foreground`}>
								{account.plan}
							</span>
						)}
						<LuChevronRight className="size-3.5 text-muted-foreground opacity-0 group-hover/account:opacity-100 group-focus-visible/account:opacity-100" />
					</span>
				</div>
			)}
			<div className="space-y-1">
				{windows.map((window) => (
					<QuotaWindowRow
						key={window.id}
						window={window}
						className={WINDOW_ROW_CLASS}
					/>
				))}
			</div>
		</button>
	);
}
