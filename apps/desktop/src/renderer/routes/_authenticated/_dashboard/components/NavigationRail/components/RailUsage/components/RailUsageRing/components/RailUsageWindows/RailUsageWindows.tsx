import { QuotaWindowRow } from "renderer/components/QuotaWindowRow";
import type { UsageQuotaWindow } from "renderer/hooks/host-service/useHostUsageQuota";
import { isModelScopedWindow } from "renderer/routes/_authenticated/utils/isModelScopedWindow";

const WINDOW_ROW_CLASS = "grid-cols-[minmax(0,7rem)_1fr_2.5rem_4.5rem] gap-2.5";

export function RailUsageWindows({ windows }: { windows: UsageQuotaWindow[] }) {
	const groups = [
		windows.filter((window) => !isModelScopedWindow(window)),
		windows.filter(isModelScopedWindow),
	].filter((group) => group.length > 0);

	return groups.map((group, index) => (
		<div
			key={group[0]?.id}
			className={
				index > 0 ? "space-y-2 border-t px-3 py-2.5" : "space-y-2 px-3 py-2.5"
			}
		>
			{group.map((window) => (
				<QuotaWindowRow
					key={window.id}
					window={window}
					className={WINDOW_ROW_CLASS}
				/>
			))}
		</div>
	));
}
