import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";

export function mostRecentTerminalRow(
	rows: readonly TerminalRowData[],
): TerminalRowData | null {
	let recent: TerminalRowData | null = null;
	for (const row of rows) {
		if (!recent || row.ts > recent.ts) recent = row;
	}
	return recent;
}
