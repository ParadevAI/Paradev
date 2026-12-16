import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createExecServer,
	type ExecServer,
	runConformance,
} from "@superset/exec-server";
import { Hono } from "hono";
import { PskHostAuthProvider } from "../providers/host-auth";
import { registerExecRoutes } from "./execRoutes";

let root: string;
let server: ExecServer;
let http: ReturnType<typeof Bun.serve>;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "exec-routes-"));
	server = createExecServer({ root: join(root, "jobs"), cwd: root });
	const app = new Hono();
	registerExecRoutes(app, {
		server,
		hostAuth: new PskHostAuthProvider("host-secret"),
	});
	http = Bun.serve({ port: 0, fetch: app.fetch });
});

afterEach(() => {
	http.stop(true);
	server.stopAll();
	rmSync(root, { recursive: true, force: true });
});

describe("/exec/v1 on the host-service", () => {
	it("passes the conformance suite behind the host's auth", async () => {
		const report = await runConformance({
			baseUrl: http.url.href,
			token: "host-secret",
		});
		expect(report.failed).toEqual([]);
	});
});
