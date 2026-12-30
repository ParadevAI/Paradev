import type { TerminalAttention } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";

export interface DrawerWorkspace {
	id: string;
	name: string;
	/** The project and place, read out after the name. */
	detail: string;
	avatar: { name: string; iconUrl: string | null };
	attention: TerminalAttention | null;
	creating: boolean;
	lastActiveAt: number | null;
	unreachable: boolean;
	pinned: boolean;
}
