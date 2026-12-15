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
	dropped,
	rememberedTerminalId,
	listed,
	rowsUnknown,
	settling,
	storedChats,
	autoPicked,
	restartingShell,
	rows,
}: {
	launchingSession: string | null;
	tabsHydrated: boolean;
	pick: TerminalPick | null;
	tab: string | undefined;
	fresh: string | undefined;
	/** Never shown, wherever still named: a launch that never started, a chat closed on this screen. */
	dropped: readonly string[];
	rememberedTerminalId: string | undefined;
	listed: boolean;
	rowsUnknown: boolean;
	/** The box has just woken: its list may not show every session yet. */
	settling: boolean;
	/** Chats the API keeps for this cloud workspace; null while unknown. A box may not list them, as desktop keeps their panes. */
	storedChats: ReadonlySet<string> | null;
	/** The newest stored chat the screen opened itself: like a tab desktop shows from stored chats, it goes when the box does not list it. */
	autoPicked: string | null;
	restartingShell: string | null;
	rows: readonly TerminalRowData[];
}): string | null {
	if (launchingSession) return launchingSession;
	// Nothing to resolve against until AsyncStorage answers (~165ms cold):
	// picking the first row now attaches a stream to the wrong session and
	// swaps it out from under the user when the remembered tab lands.
	if (!tabsHydrated) return null;
	const picked = pickedTerminal(pick, tab);
	if (fresh && !dropped.includes(fresh) && fresh === (picked ?? tab))
		return fresh;
	const candidates = [picked, tab, rememberedTerminalId].filter(
		(candidate) => !candidate || !dropped.includes(candidate),
	);
	// An unanswered or failed list says nothing about whether it is gone.
	if (!listed || rowsUnknown) {
		return candidates.find((candidate) => !!candidate) ?? null;
	}
	if (restartingShell) return restartingShell;
	for (const candidate of candidates) {
		if (!candidate) continue;
		const stored = storedChats?.has(candidate) ?? null;
		if (
			rows.some((row) => row.terminalId === candidate) ||
			(stored && candidate !== autoPicked) ||
			stored === null ||
			(settling && stored !== false)
		) {
			return candidate;
		}
	}
	return (
		mostRecentTerminalRow(
			rows.filter((row) => !dropped.includes(row.terminalId)),
		)?.terminalId ?? null
	);
}
