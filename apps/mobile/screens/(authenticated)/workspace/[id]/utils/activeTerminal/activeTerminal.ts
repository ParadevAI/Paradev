import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { mostRecentTerminalRow } from "../mostRecentTerminalRow";

export interface TerminalPick {
	terminalId: string;
	tab: string | null;
}

/** A pick made under one ?tab= is void once the screen is sent to another. */
export function pickedTerminal(
	pick: TerminalPick | null,
	tab: string | undefined,
): string | null {
	return pick && (!tab || pick.tab === tab) ? pick.terminalId : null;
}

export function activeTerminal({
	launchingSession,
	tabsHydrated,
	pick,
	tab,
	fresh,
	rememberedTerminalId,
	listed,
	rowsUnknown,
	restartingShell,
	rows,
}: {
	launchingSession: string | null;
	tabsHydrated: boolean;
	pick: TerminalPick | null;
	tab: string | undefined;
	fresh: string | undefined;
	rememberedTerminalId: string | undefined;
	listed: boolean;
	rowsUnknown: boolean;
	restartingShell: string | null;
	rows: readonly TerminalRowData[];
}): string | null {
	if (launchingSession) return launchingSession;
	// Nothing to resolve against until AsyncStorage answers (~165ms cold):
	// picking the first row now attaches a stream to the wrong session and
	// swaps it out from under the user when the remembered tab lands.
	if (!tabsHydrated) return null;
	const picked = pickedTerminal(pick, tab);
	if (fresh && fresh === (picked ?? tab)) return fresh;
	const candidates = [picked, tab, rememberedTerminalId];
	// An unanswered or failed list says nothing about whether it is gone.
	if (!listed || rowsUnknown) {
		return candidates.find((candidate) => !!candidate) ?? null;
	}
	if (restartingShell) return restartingShell;
	for (const candidate of candidates) {
		if (candidate && rows.some((row) => row.terminalId === candidate)) {
			return candidate;
		}
	}
	return mostRecentTerminalRow(rows)?.terminalId ?? null;
}
