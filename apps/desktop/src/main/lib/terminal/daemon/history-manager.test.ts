import { expect, test } from "bun:test";
import { HistoryReader } from "../../terminal-history";
import { HistoryManager } from "./history-manager";

function setup() {
	const session = {
		paneId: crypto.randomUUID(),
		workspaceId: "history-manager",
		cwd: "/test",
		cols: 80,
		rows: 24,
		isAlive: true,
		persistHistory: true,
		pid: 1,
		lastActive: 0,
	};
	const manager = new HistoryManager();
	const reader = new HistoryReader(session.workspaceId, session.paneId);
	const write = (data: string) =>
		manager.writeToHistory(session.paneId, data, () => session);
	return { manager, reader, session, write };
}

test("exit during a clear saves only post-clear output, including buffered writes", async () => {
	const { manager, reader, session, write } = setup();
	await manager.initHistoryWriter({ ...session, initialScrollback: "old" });
	write("before\x1b[3Jafter");
	write("-during");
	manager.closeHistoryWriter(session.paneId, 0);
	write("-late");
	await manager.cleanup();
	expect(await reader.readScrollback()).toBe("after-during");
	expect((await reader.readMetadata())?.endedAt).toBeString();
});

test("a reset supersedes a pending clear without restoring opted-out sessions", async () => {
	const { manager, reader, session, write } = setup();
	await manager.initHistoryWriter(session);
	write("\x1b[3Jstale");
	const other = {
		...session,
		paneId: crypto.randomUUID(),
		persistHistory: false,
	};
	const reset = manager.resetAll(
		new Map([
			[session.paneId, session],
			[other.paneId, other],
		]),
	);
	write("fresh");
	await reset;
	expect(manager.isRecording(other.paneId)).toBe(false);
	expect(await reader.readMetadata()).toMatchObject({ endedAt: undefined });
	await manager.cleanup();
	expect(await reader.readScrollback()).toBe("fresh");
});

test("deleting a pane during initialization leaves no history", async () => {
	const { manager, reader, session } = setup();
	const opening = manager.initHistoryWriter(session);
	await manager.cleanupHistory(session.paneId, session.workspaceId);
	await opening;
	expect(await reader.exists()).toBe(false);
	expect(manager.isRecording(session.paneId)).toBe(false);
});
