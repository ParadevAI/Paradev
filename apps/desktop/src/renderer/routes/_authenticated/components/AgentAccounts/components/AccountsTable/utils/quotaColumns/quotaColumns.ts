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
}

function shortLabel(window: UsageQuotaWindow): string {
	const fixed = FIXED_LABELS[window.id];
	if (fixed) return fixed;
	const scoped = window.label.split(" · ");
	return scoped[scoped.length - 1] ?? window.label;
}

export function quotaColumns(accounts: UsageAccount[]): QuotaColumn[] {
	const columns: QuotaColumn[] = [];
	for (const account of accounts) {
		for (const window of account.windows) {
			if (columns.some((column) => column.id === window.id)) continue;
			columns.push({ id: window.id, label: shortLabel(window) });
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
