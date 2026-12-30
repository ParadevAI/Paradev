import type { ChatSize } from "./content";

/** Fixed ids, so seeding again replaces the same rows and touches no others. */
export const STAND_IN_ENVIRONMENT_ID = "c4a70000-0000-4000-8000-000000000000";

export interface StandInChat {
	size: ChatSize;
	workspaceId: string;
	sessionId: string;
	harnessSessionId: string;
	name: string;
}

const chat = (size: ChatSize, digit: number): StandInChat => ({
	size,
	workspaceId: `c4a70000-0000-4000-8000-00000000001${digit}`,
	sessionId: `c4a70000-0000-4000-8000-00000000002${digit}`,
	harnessSessionId: `c4a70000-0000-4000-8000-00000000003${digit}`,
	name: `chat-open-${size}`,
});

export const STAND_IN_CHATS: StandInChat[] = [
	chat("short", 1),
	chat("p90", 2),
	chat("p99", 3),
];

export const STAND_IN_HARNESS = "claude-code";
