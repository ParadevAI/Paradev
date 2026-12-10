import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";

/** A sleep ends a box's shells, so the terminal the workspace was left on is missing once it wakes. */
export function shellToRestart({
	afterWake,
	listed,
	candidate,
	rememberedTerminalId,
	rememberedKind,
	rows,
	abandoned = null,
}: {
	afterWake: boolean;
	listed: boolean;
	candidate: string | null;
	rememberedTerminalId: string | undefined;
	rememberedKind: SessionTabKind | undefined;
	rows: readonly { terminalId: string }[];
	abandoned?: string | null;
}): string | null {
	if (!afterWake || !listed || candidate === null) return null;
	if (candidate === abandoned) return null;
	if (candidate !== rememberedTerminalId || rememberedKind !== "terminal")
		return null;
	return rows.some((row) => row.terminalId === candidate) ? null : candidate;
}
