import { spawn } from "node:child_process";
import { BOX_CREDENTIAL_HEADER } from "./box-auth";
import { READ_FILES_SCRIPT, REMOVE_FILES_SCRIPT } from "./box-scripts";
import type { Box, BoxProvider } from "./boxes";

/** The runner's port inside the image. */
const RUNNER_PORT = 7700;
/** Where the box's proxy listens, on the loopback the box shares with it. */
const PROXY_PORT = 7701;
const BOX_ID_LABEL = "paradev.box-id";
const WAKE_TIMEOUT_MS = 30_000;
const POLL_MS = 100;
const HEALTH_REQUEST_MS = 5_000;
/** How long a wake waits for a running box's runner to answer before it replaces the box. */
const RUNNING_WAIT_MS = 10_000;
/** Longer than one wake: the wait for a running box, the containers' start, and the wait for the runner. */
const WAKE_BUDGET_MS = 90_000;

const volume = (agentId: string) => `paradev-dev-agent-${agentId}`;
const container = (agentId: string) => `paradev-dev-box-${agentId}`;
const proxyContainer = (agentId: string) => `paradev-dev-proxy-${agentId}`;

/**
 * The box's proxy, as a sandbox's network proxy is in a deployment: forwards
 * the box's requests to the API with the box's credential added, streaming
 * both ways.
 */
const PROXY_SCRIPT = `
const http = require("node:http"), https = require("node:https");
const upstream = new URL(process.env.DEV_UPSTREAM);
const base = upstream.pathname.replace(/\\/$/, "");
http.createServer((req, res) => {
  const headers = { ...req.headers, host: upstream.host, "${BOX_CREDENTIAL_HEADER}": process.env.DEV_BOX_CREDENTIAL };
  const out = (upstream.protocol === "https:" ? https : http).request(upstream.origin + base + req.url, { method: req.method, headers }, (answer) => {
    res.writeHead(answer.statusCode, answer.headers);
    answer.pipe(res);
  });
  out.on("error", () => res.headersSent ? res.destroy() : res.writeHead(502).end());
  req.pipe(out);
}).listen(${PROXY_PORT}, "127.0.0.1");`;

/**
 * Writes files into `/agent` from a throwaway container: the volume is only
 * reachable from containers. Each file is written beside its place and
 * renamed into it, so the runner never reads half of one.
 */
const WRITE_FILES_SCRIPT = `
const fs = require("node:fs"), path = require("node:path");
let input = "";
process.stdin.on("data", (d) => (input += d)).on("end", () => {
  for (const [rel, content] of Object.entries(JSON.parse(input))) {
    const file = path.join("/agent", rel);
    if (!file.startsWith("/agent/")) throw new Error("path escapes /agent: " + rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = file + ".tmp-" + require("node:crypto").randomUUID();
    fs.writeFileSync(temp, content);
    fs.renameSync(temp, file);
  }
});`;

/** One docker CLI call. Tests stand in for it. `bytes` is stdout as it came. */
export type DockerCli = (
	args: string[],
	opts?: {
		env?: Record<string, string>;
		stdin?: string | Uint8Array;
		timeoutMs?: number;
	},
) => Promise<{
	ok: boolean;
	stdout: string;
	stderr: string;
	bytes?: Buffer;
	signal?: string;
}>;

const dockerCli: DockerCli = (args, opts = {}) =>
	new Promise((resolve) => {
		const child = spawn("docker", args, {
			env: { ...process.env, ...opts.env },
			stdio: [opts.stdin === undefined ? "ignore" : "pipe", "pipe", "pipe"],
			...(opts.timeoutMs ? { timeout: opts.timeoutMs } : {}),
		});
		child.stdin?.end(opts.stdin);
		const out: Buffer[] = [];
		let stderr = "";
		child.stdout?.on("data", (chunk: Buffer) => {
			out.push(chunk);
		});
		child.stderr?.on("data", (chunk) => {
			stderr += chunk;
		});
		child.on("error", (error) =>
			resolve({ ok: false, stdout: "", stderr: error.message }),
		);
		child.on("close", (code, signal) => {
			const bytes = Buffer.concat(out);
			resolve({
				ok: code === 0,
				stdout: bytes.toString("utf8").trim(),
				stderr: stderr.trim(),
				bytes,
				...(signal ? { signal } : {}),
			});
		});
	});

/** Why a `docker exec` gave nothing back. A box stopped under the command leaves stderr empty. */
function execFailure(
	ran: { stderr: string; signal?: string },
	timeoutMs?: number,
): string {
	if (ran.signal) return `the command did not end in ${timeoutMs} ms`;
	if (!ran.stderr) return "the box stopped while the command ran";
	if (/No such container|is not running/i.test(ran.stderr))
		return "the box is not running";
	return `docker exec failed: ${ran.stderr}`;
}

/** `-e NAME` without a value makes docker read it from its own env, so secrets never appear in argv. */
const envFlags = (env: Record<string, string>) =>
	Object.keys(env).flatMap((name) => ["-e", name]);

/**
 * Local boxes: one container per Dev from the box image, with a named volume
 * at `/agent`. Each box shares the network of a small proxy container that
 * holds the box's credential and forwards to the API, so the box reaches the
 * API at its own loopback and never sees the credential.
 */
export function dockerBoxes(opts: {
	image: string;
	/** The API's routes for boxes, as a container reaches them. */
	upstreamUrl: string;
	docker?: DockerCli;
	healthy?: (url: string) => Promise<boolean>;
	sleep?: (ms: number) => Promise<void>;
}): BoxProvider & { boxApiUrl: string } {
	const docker = opts.docker ?? dockerCli;
	const healthy =
		opts.healthy ??
		((url) =>
			fetch(`${url}/health`, {
				signal: AbortSignal.timeout(HEALTH_REQUEST_MS),
			}).then(
				(response) => response.ok,
				() => false,
			));
	const sleep =
		opts.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

	async function must(
		args: string[],
		env?: Record<string, string>,
		stdin?: string | Uint8Array,
	) {
		const result = await docker(args, { env, stdin });
		if (!result.ok)
			throw new Error(`docker ${args[0]} failed: ${result.stderr}`);
		return result.stdout;
	}

	/** The box whose runner answers, polled until `deadline`. */
	async function answering(
		agentId: string,
		deadline: number,
	): Promise<Box | null> {
		for (;;) {
			const box = await containerBox(agentId);
			if (box && (await healthy(box.url))) return box;
			if (Date.now() >= deadline) return null;
			await sleep(POLL_MS);
		}
	}

	/** Running containers, whether or not the runner answers yet. */
	async function containerBox(agentId: string): Promise<Box | null> {
		const inspect = await docker([
			"inspect",
			"--format",
			`{{.State.Running}} {{index .Config.Labels "${BOX_ID_LABEL}"}}`,
			container(agentId),
		]);
		const [running, boxId] = inspect.stdout.split(" ");
		if (!inspect.ok || running !== "true" || !boxId) return null;
		const port = await docker([
			"port",
			proxyContainer(agentId),
			`${RUNNER_PORT}/tcp`,
		]);
		const hostPort = port.stdout.split("\n")[0]?.split(":").at(-1);
		return port.ok && hostPort
			? { id: boxId, url: `http://127.0.0.1:${hostPort}` }
			: null;
	}

	async function stop(agentId: string) {
		await docker(["rm", "-f", container(agentId), proxyContainer(agentId)]);
	}

	return {
		boxApiUrl: `http://127.0.0.1:${PROXY_PORT}`,
		wakeBudgetMs: WAKE_BUDGET_MS,
		// Only a box whose runner answers: a turn is sent to what this returns.
		async status(agentId) {
			const box = await containerBox(agentId);
			return box && (await healthy(box.url)) ? box : null;
		},
		stop,
		async destroy(agentId) {
			await stop(agentId);
			await docker(["volume", "rm", "-f", volume(agentId)]);
		},
		async readFiles(agentId, paths, maxBytes) {
			const out = await must(
				[
					"run",
					"--rm",
					"-i",
					"-v",
					`${volume(agentId)}:/agent:ro`,
					"--entrypoint",
					"node",
					opts.image,
					"-e",
					READ_FILES_SCRIPT,
				],
				undefined,
				JSON.stringify({ paths, maxBytes }),
			);
			return JSON.parse(out) as Record<string, string | null>;
		},
		async removeFiles(agentId, paths) {
			if (paths.length === 0) return;
			await must(
				[
					"run",
					"--rm",
					"-i",
					"-v",
					`${volume(agentId)}:/agent`,
					"--entrypoint",
					"node",
					opts.image,
					"-e",
					REMOVE_FILES_SCRIPT,
				],
				undefined,
				JSON.stringify(paths),
			);
		},
		commands(agentId) {
			const name = container(agentId);
			return {
				async run({ script, env, detached, timeoutMs }) {
					const ran = await docker(
						[
							"exec",
							...(detached ? ["-d"] : []),
							"-w",
							"/agent",
							...envFlags(env),
							name,
							"node",
							"-e",
							script,
						],
						{ env, timeoutMs },
					);
					if (!ran.ok && !ran.stdout)
						throw new Error(execFailure(ran, timeoutMs));
					return {
						exitCode: ran.ok ? 0 : 1,
						stdout: ran.stdout,
						stderr: ran.stderr,
					};
				},
				async readFile(path, maxBytes) {
					const read = await docker([
						"exec",
						name,
						"head",
						"-c",
						String(maxBytes + 1),
						"--",
						path,
					]);
					if (read.ok) return new Uint8Array(read.bytes ?? Buffer.alloc(0));
					if (/No such file/i.test(read.stderr)) return null;
					throw new Error(execFailure(read));
				},
				async writeFile(path, bytes) {
					await must(
						[
							"exec",
							"-i",
							name,
							"sh",
							"-c",
							'mkdir -p "$(dirname "$1")" && cat > "$1"',
							"sh",
							path,
						],
						undefined,
						bytes,
					);
				},
			};
		},

		async wake(agentId, { boxId, credential, env, files }) {
			// Another wake's box may be up before its runner answers.
			if (await containerBox(agentId)) {
				const running = await answering(agentId, Date.now() + RUNNING_WAIT_MS);
				if (running) return running;
			}
			await stop(agentId);
			if (files && Object.keys(files).length > 0) {
				await must(
					[
						"run",
						"--rm",
						"-i",
						"-v",
						`${volume(agentId)}:/agent`,
						"--entrypoint",
						"node",
						opts.image,
						"-e",
						WRITE_FILES_SCRIPT,
					],
					undefined,
					JSON.stringify(files),
				);
			}
			try {
				const proxyEnv = {
					DEV_UPSTREAM: opts.upstreamUrl,
					DEV_BOX_CREDENTIAL: credential,
				};
				await must(
					[
						"run",
						"-d",
						"--name",
						proxyContainer(agentId),
						"-p",
						`127.0.0.1::${RUNNER_PORT}`,
						"--add-host",
						"host.docker.internal:host-gateway",
						...envFlags(proxyEnv),
						"--entrypoint",
						"node",
						opts.image,
						"-e",
						PROXY_SCRIPT,
					],
					proxyEnv,
				);
				const boxEnv = { ...env, DEV_BOX_ID: boxId };
				await must(
					[
						"run",
						"-d",
						"--name",
						container(agentId),
						"--label",
						`${BOX_ID_LABEL}=${boxId}`,
						"-v",
						`${volume(agentId)}:/agent`,
						"--network",
						`container:${proxyContainer(agentId)}`,
						...envFlags(boxEnv),
						opts.image,
					],
					boxEnv,
				);
			} catch (error) {
				// Another wake took the names first: its box is the one to wait for.
				const taken = /already in use/i.test(String(error));
				if (!taken && !(await containerBox(agentId))) throw error;
			}
			const box = await answering(agentId, Date.now() + WAKE_TIMEOUT_MS);
			if (box) return box;
			const logs = await docker(["logs", "--tail", "20", container(agentId)]);
			// Left up, the next turn would find it "running" and be refused by it.
			await stop(agentId);
			throw new Error(
				`the box did not become healthy: ${logs.stdout} ${logs.stderr}`,
			);
		},
	};
}
