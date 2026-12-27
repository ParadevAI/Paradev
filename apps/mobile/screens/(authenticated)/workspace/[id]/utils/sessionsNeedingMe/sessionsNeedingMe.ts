import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { attentionBucket } from "@/screens/(authenticated)/(home)/home/utils/rowAttention";

/** Badge text: how many sessions other than the open one wait on the user. */
export function sessionsNeedingMe(
	rows: readonly TerminalRowData[],
	activeTerminalId: string | null,
): string | undefined {
	const count = rows.filter((row) => {
		if (row.terminalId === activeTerminalId) return false;
		const bucket = attentionBucket(row.attention);
		return bucket === "input" || bucket === "review";
	}).length;
	return count > 0 ? String(count) : undefined;
}
