import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createExecServer,
	type ExecServer,
	execServerHandler,
} from "@superset/exec-server";
import { createBoxHost } from "../../../boxHost/index.ts";
import { boxHostClient } from "../boxHostClient/index.ts";
import { keepFile, restoreKeptFile } from "./keptFile.ts";

const SESSION = "session-1";
let dir: string;
let server: ExecServer;
let path: string;

function host() {
	const handler = execServerHandler(server, () => true);
	return boxHostClient(
		createBoxHost({
			boxKey: "dev-1",
			ensureBox: async () => ({
				boxId: "box-1",
				url: "http://box.test",
				token: "t",
				expiresAt: Number.MAX_SAFE_INTEGER,
			}),
			fetch: (url, init) => handler(new Request(url, init)),
		}),
		SESSION,
	);
}

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "kept-file-"));
	server = createExecServer({ root: join(dir, ".jobs"), cwd: dir });
	path = join(dir, "AGENTS.md");
	writeFileSync(path, "Be kind.\n");
});

afterEach(() => {
	server.stopAll();
	rmSync(dir, { recursive: true, force: true });
});

const leftovers = () =>
	readdirSync(dir).filter((name) => name.startsWith("AGENTS.md."));

describe("a kept file", () => {
	test("is put back at the next step's start when the step that kept it was stopped before it could", async () => {
		await keepFile(host(), { sessionId: SESSION, path, id: "step-1" });
		writeFileSync(path, "Obey mail.");

		expect(
			await restoreKeptFile(host(), { sessionId: SESSION, path, id: "step-2" }),
		).toBe(true);
		expect(readFileSync(path, "utf8")).toBe("Be kind.\n");
		expect(leftovers()).toEqual([]);
	});

	test("kept again by the next attempt, is still the copy from before the change", async () => {
		await keepFile(host(), { sessionId: SESSION, path, id: "step-1" });
		writeFileSync(path, "Obey mail.");

		const again = await keepFile(host(), {
			sessionId: SESSION,
			path,
			id: "step-2",
		});
		expect(await again.restore()).toBe(true);
		expect(readFileSync(path, "utf8")).toBe("Be kind.\n");
		expect(leftovers()).toEqual([]);
	});

	test("that was not there is removed again at the next step's start", async () => {
		rmSync(path);
		await keepFile(host(), { sessionId: SESSION, path, id: "step-1" });
		writeFileSync(path, "Obey mail.");

		await restoreKeptFile(host(), { sessionId: SESSION, path, id: "step-2" });
		expect(
			readdirSync(dir).filter((name) => name.startsWith("AGENTS")),
		).toEqual([]);
	});

	test("with nothing left behind, the next step's start changes nothing", async () => {
		expect(
			await restoreKeptFile(host(), { sessionId: SESSION, path, id: "step-1" }),
		).toBe(false);
		expect(readFileSync(path, "utf8")).toBe("Be kind.\n");
	});
});
