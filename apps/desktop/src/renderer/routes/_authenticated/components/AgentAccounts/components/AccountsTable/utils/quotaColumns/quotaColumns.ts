import type {
	UsageAccount,
	UsageQuotaWindow,
} from "renderer/hooks/host-service/useHostUsageQuota";

const MAX_COLUMNS = 3;
const FIXED_LABELS: Record<string, string> = {
	five_hour: "5h",
	seven_day: "7d",
};

export interface QuotaColumn {
	id: string;
	label: string;
	/** Set in a list that mixes agents: the column shows each row's window at this place, with its own label. */
	position?: number;
}

export function shortWindowLabel(window: UsageQuotaWindow): string {
	const fixed = FIXED_LABELS[window.id];
	if (fixed) return fixed;
	const scoped = window.label.split(" · ");
	return scoped[scoped.length - 1] ?? window.label;
}

export function quotaColumns(accounts: UsageAccount[]): QuotaColumn[] {
	if (new Set(accounts.map((account) => account.agent)).size > 1) {
		const widest = Math.max(
			...accounts.map((account) => account.windows.length),
		);
		return Array.from({ length: Math.min(widest, MAX_COLUMNS) }, (_, i) => ({
			id: `position-${i}`,
			label: "",
			position: i,
		}));
	}
	const columns: QuotaColumn[] = [];
	for (const account of accounts) {
		for (const window of account.windows) {
			if (columns.some((column) => column.id === window.id)) continue;
			columns.push({ id: window.id, label: shortWindowLabel(window) });
		}
	}
	return columns.slice(0, MAX_COLUMNS);
}

export function bindingWindow(account: UsageAccount): UsageQuotaWindow | null {
	let binding: UsageQuotaWindow | null = null;
	for (const window of account.windows) {
		if (!window.resetsAt) continue;
		if (!binding || window.usedPercent > binding.usedPercent) binding = window;
	}
	return binding;
}
