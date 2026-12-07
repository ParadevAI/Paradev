import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { mostRecentTerminalRow } from "../../../utils/mostRecentTerminalRow";

/**
 * The session to show: the first candidate the lists still have. A candidate
 * known to be a chat stays while the chat list has not answered, since its
 * absence from the terminal rows says nothing then.
 */
export function activeSession({
	candidates,
	rows,
	listed,
	chatsListed,
	knownChats,
}: {
	candidates: readonly (string | null | undefined)[];
	rows: readonly TerminalRowData[];
	listed: boolean;
	chatsListed: boolean;
	knownChats: readonly (string | null | undefined)[];
}): string | null {
	if (!listed) return candidates.find((candidate) => !!candidate) ?? null;
	for (const candidate of candidates) {
		if (!candidate) continue;
		if (rows.some((row) => row.terminalId === candidate)) return candidate;
		if (!chatsListed && knownChats.includes(candidate)) return candidate;
	}
	return mostRecentTerminalRow(rows)?.terminalId ?? null;
}
