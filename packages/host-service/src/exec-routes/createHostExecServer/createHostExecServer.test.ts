import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExecServer } from "@superset/exec-server";
import { createHostExecServer } from "./createHostExecServer";

const roots: string[] = [];
const servers: ExecServer[] = [];

function orgHost(env: NodeJS.ProcessEnv = {}) {
	const root = mkdtempSync(join(tmpdir(), "host-exec-"));
	roots.push(root);
	const server = createHostExecServer({
		dbPath: join(root, "host.db"),
		env: { PATH: process.env.PATH, ...env },
	});
	servers.push(server);
	return server;
}

async function outputOf(
	server: ExecServer,
	sessionId: string,
	command: string,
) {
	const { processId } = await server.call("process/start", {
		callId: `${sessionId}:1`,
		sessionId,
		command,
	});
	let text = "";
	let fromOffset = 0;
	for (;;) {
		const out = await server.call("process/read", {
			sessionId,
			processId,
			fromOffset,
			waitMs: 2_000,
		});
		text += out.chunk;
		fromOffset = out.nextOffset;
		if (out.status !== "running") return text;
	}
}

afterEach(() => {
	for (const server of servers.splice(0)) server.stopAll();
	for (const root of roots.splice(0))
		rmSync(root, { recursive: true, force: true });
});

describe("createHostExecServer", () => {
	it("does not give commands the host-service's own secrets", async () => {
		const server = orgHost({
			AUTH_TOKEN: "user-token",
			HOST_SERVICE_SECRET: "psk",
			ORGANIZATION_ID: "org",
			KEPT: "kept",
		});
		expect(
			await outputOf(
				server,
				"s1",
				'echo "$AUTH_TOKEN:$HOST_SERVICE_SECRET:$ORGANIZATION_ID:$KEPT"',
			),
		).toBe(":::kept\n");
	});

	it("keeps each organization's jobs in its own folder", async () => {
		const orgA = orgHost();
		const orgB = orgHost();
		await outputOf(orgB, "org-b-session", "echo private");
		expect((await orgA.call("process/list", {})).processes).toEqual([]);
	});
});
