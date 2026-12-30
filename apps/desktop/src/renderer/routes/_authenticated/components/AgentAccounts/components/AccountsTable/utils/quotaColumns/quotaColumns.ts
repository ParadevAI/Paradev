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
	/** Mixed providers can use different IDs for the same time window. */
	position?: number;
}

export function shortWindowLabel(window: UsageQuotaWindow): string {
	const fixed = FIXED_LABELS[window.id];
	if (fixed) return fixed;
	const scoped = window.label.split(" · ");
	return scoped[scoped.length - 1] ?? window.label;
}

function sharedWindowLabel(accounts: UsageAccount[], position: number): string {
	let label: string | undefined;
	for (const account of accounts) {
		const window = account.windows[position];
		if (!window) continue;
		const current =
			window.label === "Session (5h)"
				? "5h"
				: window.label === "Weekly"
					? "7d"
					: shortWindowLabel(window);
		if (label !== undefined && current !== label) return "";
		label = current;
	}
	return label ?? "";
}

export function quotaColumns(accounts: UsageAccount[]): QuotaColumn[] {
	if (new Set(accounts.map((account) => account.agent)).size > 1) {
		const widest = Math.max(
			...accounts.map((account) => account.windows.length),
		);
		return Array.from(
			{ length: Math.min(widest, MAX_COLUMNS) },
			(_, position) => ({
				id: `position-${position}`,
				label: sharedWindowLabel(accounts, position),
				position,
			}),
		);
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
