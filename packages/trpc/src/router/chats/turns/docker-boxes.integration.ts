import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createBoxClient } from "@superset/dev-runtime/boxClient";
import { localJobEvents } from "@superset/dev-runtime/localBox";
import { dockerBoxes } from "./docker-boxes";

const IMAGE = "node:22-slim";
const AGENT = crypto.randomUUID();
const SESSION = crypto.randomUUID();
const CONTAINER = `paradev-dev-box-${AGENT}`;

const docker = (...args: string[]) =>
	promisify(execFile)("docker", args).then(
		() => true,
		() => false,
	);
const hasDocker =
	(await docker("info")) &&
	((await docker("image", "inspect", IMAGE)) || (await docker("pull", IMAGE)));

// A cold Docker daemon can take longer than a test hook to start the box.
// Keep it attached so --rm also cleans up when the test process exits.
async function startBox() {
	const box = Bun.spawn(
		[
			"docker",
			"run",
			"--rm",
			"-i",
			"--network",
			"host",
			"--workdir",
			"/agent",
			"--name",
			CONTAINER,
			IMAGE,
			"sh",
			"-c",
			"echo ready && exec cat",
		],
		{ stdin: "pipe", stdout: "pipe", stderr: "inherit" },
	);
	const deadline = setTimeout(() => box.kill("SIGKILL"), 30_000);
	const reader = box.stdout.getReader();
	try {
		const { done } = await reader.read();
		if (done) {
			const exit = await box.exited;
			throw new Error(
				`the box container ${CONTAINER} did not start (${box.signalCode ?? `exit ${exit}`})`,
			);
		}
		box.unref();
		return box;
	} catch (error) {
		box.stdin.end();
		throw error;
	} finally {
		clearTimeout(deadline);
		reader.releaseLock();
	}
}

// Bun applies test name filters after module setup. Only fail a selected suite.
const [startup] = await Promise.allSettled([hasDocker ? startBox() : null]);

describe.skipIf(!hasDocker)(
	"a Docker box runs the box client's scripts",
	() => {
		let events: Awaited<ReturnType<typeof localJobEvents>>;
		const wakes: (() => void)[] = [];

		beforeAll(async () => {
			if (startup.status === "rejected") throw startup.reason;
			events = await localJobEvents(() => {
				for (const wake of wakes.splice(0)) wake();
			});
		});

		afterAll(async () => {
			if (startup.status === "fulfilled" && startup.value) {
				startup.value.stdin.end();
				await startup.value.exited;
			}
			await events?.close();
		});

		const client = () =>
			createBoxClient({
				box: async () =>
					dockerBoxes({ image: IMAGE, upstreamUrl: "" }).commands(AGENT),
				env: { DEV_TURN_TOKEN: "turn-token" },
				apiUrl: events.url,
			});

		test("files, a command's output and its env", async () => {
			const box = client();
			await box.writeFile({
				path: "/agent/notes/a.txt",
				base64: Buffer.from("hello").toString("base64"),
			});
			expect(await box.readFile({ path: "/agent/notes/a.txt" })).toEqual({
				base64: Buffer.from("hello").toString("base64"),
				size: 5,
			});
			expect(await box.readdir({ path: "/agent/notes" })).toEqual([
				{ name: "a.txt", isDirectory: false },
			]);

			const { jobId } = await box.exec({
				callId: "env",
				sessionId: SESSION,
				command: 'cat notes/a.txt; echo " $DEV_TURN_TOKEN"',
			});
			const out = await box.output({
				sessionId: SESSION,
				jobId,
				fromOffset: 0,
				waitMs: 10_000,
			});
			expect(out).toMatchObject({
				status: "done",
				chunk: "hello turn-token\n",
			});
		});

		test("a background job's exit reaches the API from the box", async () => {
			const box = client();
			const posted = new Promise<void>((resolve) => wakes.push(resolve));
			const { jobId } = await box.exec({
				callId: "exit",
				sessionId: SESSION,
				command: "exit 2",
				notify: { exit: true },
			});
			await posted;
			expect(events.events).toContainEqual({ jobId, event: "exited" });
			expect(await box.jobStatus({ sessionId: SESSION, jobId })).toMatchObject({
				status: "failed",
				exitCode: 2,
			});
		});
	},
);
