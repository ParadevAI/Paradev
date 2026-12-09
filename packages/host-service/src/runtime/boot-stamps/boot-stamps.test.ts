import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Sentry from "@sentry/node";
import {
	readBootStamps,
	recordBootStamp,
	startSandboxBoxLogForward,
} from "./boot-stamps";

describe("recordBootStamp", () => {
	let dir: string;
	const previous = process.env.SUPERSET_SANDBOX_BOOT_LOG;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "boot-stamps-"));
	});

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
		if (previous === undefined) delete process.env.SUPERSET_SANDBOX_BOOT_LOG;
		else process.env.SUPERSET_SANDBOX_BOOT_LOG = previous;
	});

	it("appends to the boot log the script started and reads it back", () => {
		const path = join(dir, "boot.log");
		process.env.SUPERSET_SANDBOX_BOOT_LOG = path;
		recordBootStamp("boot.start", 1789000000000);
		recordBootStamp("host.listening", 1789000004321);
		expect(readFileSync(path, "utf8")).toBe(
			"1789000000000 boot.start\n1789000004321 host.listening\n",
		);
		expect(readBootStamps()).toEqual([
			{ phase: "boot.start", at: 1789000000000 },
			{ phase: "host.listening", at: 1789000004321 },
		]);
	});

	it("records nothing without a boot log", () => {
		delete process.env.SUPERSET_SANDBOX_BOOT_LOG;
		recordBootStamp("host.listening");
		expect(readBootStamps()).toEqual([]);
	});
});

describe("startSandboxBoxLogForward", () => {
	let dir: string;
	let calls: Array<[string, string, Record<string, unknown>]>;
	let spies: Array<{ mockRestore: () => void }>;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "box-logs-"));
		calls = [];
		spies = (["info", "warn"] as const).map((level) =>
			spyOn(Sentry.logger, level).mockImplementation(
				(...[message, attributes]: Parameters<typeof Sentry.logger.info>) => {
					calls.push([
						level,
						String(message),
						attributes as Record<string, unknown>,
					]);
				},
			),
		);
	});

	afterEach(() => {
		for (const spy of spies) spy.mockRestore();
		rmSync(dir, { recursive: true, force: true });
	});

	function start(): () => void {
		let tick = () => {};
		startSandboxBoxLogForward({
			files: [
				{ path: join(dir, "boot.log"), source: "boot" },
				{ path: join(dir, "memguard.log"), source: "memguard" },
			],
			offsetsPath: join(dir, "offsets.json"),
			every: (run) => {
				tick = run;
				return () => {};
			},
		});
		return tick;
	}

	it("sends each line once: a stamp as boot.phase, any other line as it is", () => {
		appendFileSync(
			join(dir, "boot.log"),
			[
				"1789000050000 boot.start pid=2 bundle=bbbb",
				"setup step install-host at af6c2f761556, skipping",
				"1789000050200 checkout.fetched . main",
				"",
			].join("\n"),
		);
		appendFileSync(
			join(dir, "memguard.log"),
			"1789000050300 memguard reap pid=7 bun rss=900MB adj=500 avail",
		);
		const tick = start();
		tick();
		tick();
		appendFileSync(join(dir, "memguard.log"), "able=10MB\n");
		tick();
		expect(calls).toEqual([
			[
				"info",
				"boot.phase",
				{
					"log.source": "boot",
					"boot.phase": "boot.start",
					"boot.at": 1789000050000,
					"boot.ms": 0,
					"boot.detail": "pid=2 bundle=bbbb",
				},
			],
			[
				"info",
				"setup step install-host at af6c2f761556, skipping",
				{ "log.source": "boot" },
			],
			[
				"info",
				"boot.phase",
				{
					"log.source": "boot",
					"boot.phase": "checkout.fetched",
					"boot.at": 1789000050200,
					"boot.ms": 200,
					"boot.detail": ". main",
				},
			],
			[
				"info",
				"1789000050300 memguard reap pid=7 bun rss=900MB adj=500 available=10MB",
				{ "log.source": "memguard" },
			],
		]);
	});

	it("sends a file's first lines when they are written after it starts", () => {
		const tick = start();
		tick();
		appendFileSync(join(dir, "memguard.log"), "1789000000100 memguard start\n");
		tick();
		expect(calls.map(([, message]) => message)).toEqual([
			"1789000000100 memguard start",
		]);
	});

	it("does not send memguard's rank lines", () => {
		appendFileSync(
			join(dir, "memguard.log"),
			[
				"1789000000100 memguard rank pid=42 node -900->500",
				"1789000000200 memguard pressure available=90MB floor=100MB nothing to reap",
				"",
			].join("\n"),
		);
		start()();
		expect(calls.map(([, message]) => message)).toEqual([
			"1789000000200 memguard pressure available=90MB floor=100MB nothing to reap",
		]);
	});

	it("resumes where the previous host-service of this boot stopped, timing from the boot's first stamp", () => {
		appendFileSync(join(dir, "boot.log"), "1789000000000 boot.start pid=1\n");
		start()();
		appendFileSync(join(dir, "boot.log"), "1789000000500 host.ready\n");
		start()();
		expect(
			calls.map(([, , attributes]) => [
				attributes["boot.phase"],
				attributes["boot.ms"],
			]),
		).toEqual([
			["boot.start", 0],
			["host.ready", 500],
		]);
	});
});
