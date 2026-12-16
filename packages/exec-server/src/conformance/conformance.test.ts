import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execServerHandler } from "../handler";
import { createExecServer, type ExecServer } from "../server";
import { runConformance } from "./conformance";

let root: string;
let server: ExecServer;
let http: ReturnType<typeof Bun.serve>;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "exec-conformance-"));
	server = createExecServer({ root: join(root, "jobs"), cwd: root });
	http = Bun.serve({
		port: 0,
		fetch: execServerHandler(
			server,
			(request) => request.headers.get("authorization") === "Bearer t0ken",
		),
	});
});

afterEach(() => {
	http.stop(true);
	server.stopAll();
	rmSync(root, { recursive: true, force: true });
});

describe("runConformance", () => {
	it("passes against an in-process exec server", async () => {
		const report = await runConformance({
			baseUrl: http.url.href,
			token: "t0ken",
		});
		expect(report.failed).toEqual([]);
		expect(report.passed.length).toBeGreaterThan(10);
	});
});
