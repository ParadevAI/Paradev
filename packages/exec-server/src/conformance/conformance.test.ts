import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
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

	it("keeps its scratch folder's commands inside it when the temp path has a space", async () => {
		const near = join(root, "space");
		const bin = join(root, "bin");
		mkdirSync(near);
		mkdirSync(bin);
		writeFileSync(join(near, "keep"), "");
		writeFileSync(
			join(bin, "mktemp"),
			`#!/bin/sh\nmkdir -p '${root}/space tmp/scratch' && echo '${root}/space tmp/scratch'\n`,
		);
		chmodSync(join(bin, "mktemp"), 0o755);
		const spaced = createExecServer({
			root: join(root, "jobs-spaced"),
			cwd: root,
			baseEnv: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
		});
		const spacedHttp = Bun.serve({
			port: 0,
			fetch: execServerHandler(
				spaced,
				(request) => request.headers.get("authorization") === "Bearer t0ken",
			),
		});
		try {
			const report = await runConformance({
				baseUrl: spacedHttp.url.href,
				token: "t0ken",
			});
			expect(report.failed).toEqual([]);
			expect(existsSync(join(near, "keep"))).toBe(true);
		} finally {
			spacedHttp.stop(true);
			spaced.stopAll();
		}
	});
});
