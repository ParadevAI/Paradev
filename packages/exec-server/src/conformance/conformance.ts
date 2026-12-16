import { randomUUID } from "node:crypto";
import {
	type ErrorCode,
	type ExecMethod,
	type ExecParams,
	type ExecResult,
	FEATURES,
	PROTOCOL_VERSION,
} from "../protocol";

export interface ConformanceOptions {
	baseUrl: string;
	token: string;
}

export interface ConformanceReport {
	passed: string[];
	failed: Array<{ name: string; error: string }>;
}

interface ResponseBody {
	error?: { code?: string; message?: string };
}

function check(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(message);
}

export async function runConformance(
	options: ConformanceOptions,
): Promise<ConformanceReport> {
	const base = options.baseUrl.replace(/\/+$/, "");
	const sessionId = `conformance-${randomUUID().slice(0, 8)}`;
	const report: ConformanceReport = { passed: [], failed: [] };

	async function post(
		method: string,
		body: unknown,
		token: string | null = options.token,
	) {
		const headers: Record<string, string> = {
			"content-type": "application/json",
		};
		if (token !== null) headers.authorization = `Bearer ${token}`;
		const response = await fetch(`${base}/${PROTOCOL_VERSION}/${method}`, {
			method: "POST",
			headers,
			body: JSON.stringify(body),
		});
		return {
			status: response.status,
			body: (await response.json()) as ResponseBody,
		};
	}

	async function call<M extends ExecMethod>(
		method: M,
		params: ExecParams<M>,
	): Promise<ExecResult<M>> {
		const { status, body } = await post(method, params);
		if (status !== 200) {
			throw new Error(`${method} returned ${status}: ${JSON.stringify(body)}`);
		}
		return body as ExecResult<M>;
	}

	async function expectError(
		method: string,
		params: unknown,
		code: ErrorCode,
		status: number,
		token?: string | null,
	) {
		const response = await post(method, params, token);
		check(
			response.status === status && response.body?.error?.code === code,
			`${method} should fail with ${status} ${code}, got ${response.status} ${JSON.stringify(response.body)}`,
		);
	}

	async function readToEnd(processId: string) {
		let fromOffset = 0;
		let chunk = "";
		for (let round = 0; round < 50; round++) {
			const out = await call("process/read", {
				sessionId,
				processId,
				fromOffset,
				waitMs: 2_000,
			});
			chunk += out.chunk;
			fromOffset = out.nextOffset;
			if (out.status !== "running") return { ...out, chunk };
		}
		throw new Error(`${processId} did not end`);
	}

	async function run(name: string, body: () => Promise<void>) {
		try {
			await body();
			report.passed.push(name);
		} catch (error) {
			report.failed.push({
				name,
				error: error instanceof Error ? error.message : String(error),
			});
		}
	}

	let scratch = "";

	await run("initialize returns the version and features", async () => {
		const result = await call("initialize", { sessionId });
		check(result.version === PROTOCOL_VERSION, `version ${result.version}`);
		for (const feature of FEATURES) {
			check(result.features.includes(feature), `no feature ${feature}`);
		}
		check(result.cwd.length > 0, "no cwd");
	});

	await run("a request without the token is refused", () =>
		expectError("initialize", { sessionId }, "UNAUTHORIZED", 401, null),
	);

	await run("an unknown method is refused", () =>
		expectError("process/fly", {}, "METHOD_NOT_FOUND", 404),
	);

	await run("bad params are refused", () =>
		expectError(
			"process/read",
			{ sessionId, processId: "j_x", fromOffset: -1, waitMs: 0 },
			"BAD_REQUEST",
			400,
		),
	);

	await run("an unknown process is not found", async () => {
		const params = { sessionId, processId: "j_missing" };
		await expectError(
			"process/read",
			{ ...params, fromOffset: 0, waitMs: 0 },
			"NOT_FOUND",
			404,
		);
		await expectError("process/terminate", params, "NOT_FOUND", 404);
	});

	await run("process/start runs a command with env", async () => {
		const started = await call("process/start", {
			callId: `${sessionId}:scratch`,
			sessionId,
			command: 'mktemp -d; printf "%s\\n" "$EXEC_CONFORMANCE"',
			env: { EXEC_CONFORMANCE: "env-ok" },
		});
		const out = await readToEnd(started.processId);
		check(out.status === "done" && out.exitCode === 0, `${out.status}`);
		const [dir, env] = out.chunk.trim().split("\n");
		if (!dir?.startsWith("/")) throw new Error(`mktemp printed ${dir}`);
		check(env === "env-ok", `env printed ${env}`);
		scratch = dir;
	});

	await run("fs methods read and write files", async () => {
		check(scratch, "no scratch folder");
		const folder = `${scratch}/a/b`;
		const file = `${folder}/f.txt`;
		const text = Buffer.from("hello").toString("base64");
		check(
			(await call("fs/createDirectory", { path: folder })).ok,
			"createDirectory",
		);
		const written = await call("fs/writeFile", { path: file, base64: text });
		check(written.size === 5, `wrote ${written.size}`);
		const read = await call("fs/readFile", { path: file });
		check(read.base64 === text && read.size === 5, "readFile content");
		const meta = await call("fs/getMetadata", { path: file });
		check(meta.exists && meta.isFile && meta.size === 5, "getMetadata");
		const missing = await call("fs/getMetadata", { path: `${scratch}/nope` });
		check(!missing.exists, "getMetadata of a missing path");
		const entries = await call("fs/readDirectory", { path: folder });
		check(
			JSON.stringify(entries) ===
				JSON.stringify([{ name: "f.txt", isDirectory: false }]),
			`readDirectory ${JSON.stringify(entries)}`,
		);
		await expectError(
			"fs/readFile",
			{ path: `${scratch}/nope` },
			"NOT_FOUND",
			404,
		);
		await expectError(
			"fs/readFile",
			{ path: "relative.txt" },
			"BAD_REQUEST",
			400,
		);
	});

	await run("a process outlives the request that started it", async () => {
		const started = await call("process/start", {
			callId: `${sessionId}:outlives`,
			sessionId,
			command: "sleep 0.3; echo late",
		});
		check(started.status === "running", `started as ${started.status}`);
		const out = await readToEnd(started.processId);
		check(out.status === "done" && out.exitCode === 0, `${out.status}`);
		check(out.chunk === "late\n", `read ${JSON.stringify(out.chunk)}`);
	});

	await run("a repeated start returns the first process", async () => {
		check(scratch, "no scratch folder");
		const params = {
			processId: "conformance_repeat",
			callId: `${sessionId}:repeat`,
			sessionId,
			command: `echo once >> ${scratch}/runs.txt; echo once`,
		};
		const first = await call("process/start", params);
		const second = await call("process/start", params);
		check(first.processId === "conformance_repeat", first.processId);
		check(second.processId === first.processId, "a second process id");
		check(second.pid === first.pid, "a second pid");
		await readToEnd(first.processId);
		await call("process/start", params);
		const runs = await call("fs/readFile", { path: `${scratch}/runs.txt` });
		check(
			Buffer.from(runs.base64, "base64").toString() === "once\n",
			"the command ran more than once",
		);
	});

	await run("process/terminate stops a process", async () => {
		const started = await call("process/start", {
			callId: `${sessionId}:terminate`,
			sessionId,
			command: "sleep 30",
		});
		const running = await call("process/list", {
			sessionId,
			status: "running",
		});
		check(
			running.processes.some((p) => p.processId === started.processId),
			"the running process is not listed",
		);
		const stopped = await call("process/terminate", {
			sessionId,
			processId: started.processId,
		});
		check(stopped.status === "killed", `status ${stopped.status}`);
	});

	await run("process/list lists the session's processes", async () => {
		const all = await call("process/list", { sessionId });
		const ids = all.processes.map((p) => p.processId);
		check(ids.includes("conformance_repeat"), `listed ${ids.join(",")}`);
		check(
			all.processes.every((p) => p.sessionId === sessionId),
			"another session's process is listed",
		);
		const running = await call("process/list", {
			sessionId,
			status: "running",
		});
		check(running.processes.length === 0, "a finished process is running");
	});

	if (scratch) {
		await run("cleanup", async () => {
			const removed = await call("process/start", {
				callId: `${sessionId}:cleanup`,
				sessionId,
				command: `rm -rf ${scratch}`,
			});
			await readToEnd(removed.processId);
		});
	}

	return report;
}
