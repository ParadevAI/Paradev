import { expect, spyOn, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HistoryReader, HistoryWriter } from "../../terminal-history";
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

function historyTest(
	name: string,
	run: (context: ReturnType<typeof setup>) => Promise<void>,
) {
	test(name, async () => {
		const home = await mkdtemp(join(tmpdir(), "history-manager-"));
		const previous = process.env.SUPERSET_HOME_DIR;
		process.env.SUPERSET_HOME_DIR = home;
		try {
			const context = setup();
			try {
				await run(context);
			} finally {
				await context.manager.cleanup();
			}
		} finally {
			if (previous === undefined) delete process.env.SUPERSET_HOME_DIR;
			else process.env.SUPERSET_HOME_DIR = previous;
			await rm(home, { recursive: true, force: true });
		}
	});
}

historyTest(
	"a reset supersedes a pending clear without restoring opted-out sessions",
	async ({ manager, reader, session, write }) => {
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
	},
);

historyTest(
	"deleting a pane during initialization leaves no history",
	async ({ manager, reader, session }) => {
		const opening = manager.initHistoryWriter(session);
		await manager.cleanupHistory(session.paneId, session.workspaceId);
		await opening;
		expect(await reader.exists()).toBe(false);
		expect(manager.isRecording(session.paneId)).toBe(false);
	},
);

historyTest(
	"successive clears open only the last replacement even on immediate exit",
	async ({ manager, reader, session, write }) => {
		await manager.initHistoryWriter(session);
		const init = spyOn(HistoryWriter.prototype, "init");
		try {
			write("\x1b[3Jfirst");
			write("discard");
			write("before\x1b[3Jlast");
			write("-tail");
			manager.closeHistoryWriter(session.paneId, 0);
			write("-late");
			await manager.cleanup();
			expect(init).toHaveBeenCalledTimes(1);
			expect(await reader.readScrollback()).toBe("last-tail");
			expect((await reader.readMetadata())?.endedAt).toBeString();
		} finally {
			init.mockRestore();
		}
	},
);

historyTest(
	"pending history drops writes over the byte cap and accepts a smaller tail",
	async ({ manager, reader, session, write }) => {
		const opening = manager.initHistoryWriter(session);
		write("first");
		write("é".repeat(128 * 1024));
		write("-last");
		await opening;
		await manager.cleanup();
		expect(await reader.readScrollback()).toBe("first-last");
	},
);
