import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";

/** Whether the Sessions menu would draw the same items for both lists. */
export function sameMenuRows(
	a: readonly TerminalRowData[],
	b: readonly TerminalRowData[],
): boolean {
	return (
		a.length === b.length &&
		a.every((row, i) => {
			const other = b[i];
			return (
				row.terminalId === other.terminalId &&
				row.title === other.title &&
				row.kind === other.kind &&
				row.agentId === other.agentId &&
				row.attention === other.attention
			);
		})
	);
}
