import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createExecServer, type ExecServer } from "./server";

const roots: string[] = [];
let server: ExecServer;

function newServer(withNotifier: boolean) {
	const root = mkdtempSync(join(tmpdir(), "exec-server-"));
	roots.push(root);
	server = createExecServer({
		root: join(root, "jobs"),
		cwd: root,
		notifier: withNotifier
			? { exited: () => {}, matched: () => {} }
			: undefined,
	});
	return server;
}

afterEach(() => {
	server.stopAll();
	for (const root of roots.splice(0))
		rmSync(root, { recursive: true, force: true });
});

describe("createExecServer", () => {
	it("offers notify only when something delivers the events", async () => {
		const without = await newServer(false).call("initialize", {
			sessionId: "s1",
		});
		expect(without.features).not.toContain("notify");
		server.stopAll();
		const withIt = await newServer(true).call("initialize", {
			sessionId: "s1",
		});
		expect(withIt.features).toContain("notify");
	});
});
