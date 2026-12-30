import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
	let calls: Array<[string, string, Record<string, unknown>, number?]>;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "box-logs-"));
		calls = [];
	});

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	function start(): () => void {
		let tick = () => {};
		startSandboxBoxLogForward({
			files: [
				{ path: join(dir, "boot.log"), source: "boot" },
				{ path: join(dir, "memguard.log"), source: "memguard" },
				{ path: join(dir, "desktop.log"), source: "desktop" },
			],
			offsetsPath: join(dir, "offsets.json"),
			every: (run) => {
				tick = run;
				return () => {};
			},
			send: (level, message, attributes = {}, at) =>
				void calls.push([level, message, attributes, at]),
		});
		return tick;
	}

	it("sends each line our scripts wrote once, at the time it was written: a stamp as boot.phase, a memguard or desktop line without its time", () => {
		appendFileSync(
			join(dir, "boot.log"),
			["1789000050000 boot.start pid=2 bundle=bbbb", ""].join("\n"),
		);
		appendFileSync(
			join(dir, "memguard.log"),
			"1789000050300 memguard reap pid=7 bun rss=900MB adj=500 avail",
		);
		appendFileSync(join(dir, "desktop.log"), "1789000050400 desktop ready\n");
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
				1789000050000,
			],
			["info", "desktop ready", { "log.source": "desktop" }, 1789000050400],
			[
				"info",
				"memguard reap pid=7 bun rss=900MB adj=500 available=10MB",
				{
					"log.source": "memguard",
					"memguard.process": "bun",
					"memguard.rss_mb": 900,
					"memguard.available_mb": 10,
				},
				1789000050300,
			],
		]);
	});

	it("keeps the output of the steps and other programs, and the checkout's repository, on the box", () => {
		appendFileSync(
			join(dir, "boot.log"),
			[
				"1789000050000 boot.start pid=2",
				"setup step install-host at af6c2f761556, skipping",
				"npm warn deprecated left-pad@1.3.0",
				"1789000050100 left-pad.js token=abc built",
				"1789000050200 checkout.cloned . https://github.com/acme/secret-repo.git",
				"",
			].join("\n"),
		);
		appendFileSync(
			join(dir, "desktop.log"),
			"[1234:ERROR:chrome] opened https://intranet.acme.test\n",
		);
		start()();
		expect(
			calls.map(([, message, attributes]) => [message, attributes]),
		).toEqual([
			[
				"boot.phase",
				{
					"log.source": "boot",
					"boot.phase": "boot.start",
					"boot.at": 1789000050000,
					"boot.ms": 0,
					"boot.detail": "pid=2",
				},
			],
			[
				"boot.phase",
				{
					"log.source": "boot",
					"boot.phase": "checkout.cloned",
					"boot.at": 1789000050200,
					"boot.ms": 200,
				},
			],
		]);
	});

	it("sends a file's first lines when they are written after it starts", () => {
		const tick = start();
		tick();
		appendFileSync(join(dir, "memguard.log"), "1789000000100 memguard start\n");
		tick();
		expect(calls.map(([, message]) => message)).toEqual(["memguard start"]);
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
			"memguard pressure available=90MB floor=100MB nothing to reap",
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
