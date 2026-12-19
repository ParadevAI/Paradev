import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";

/** The tab to keep as the workspace's last one. A launch id is not a session yet; a started new chat is one before the box lists it. */
export function tabToRemember({
	terminalId,
	starting,
	fresh,
	kind,
}: {
	terminalId: string | null;
	/** The id is a launch id whose chat has not started. */
	starting: boolean;
	fresh: boolean;
	kind: SessionTabKind | null;
}): { terminalId: string; kind: SessionTabKind | null } | null {
	if (!terminalId || starting) return null;
	return { terminalId, kind: fresh ? "chat" : kind };
}
