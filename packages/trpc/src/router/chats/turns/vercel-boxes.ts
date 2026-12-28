import { posix } from "node:path";
import {
	DEV_BOX_ID_TAG,
	DEV_BOX_RUNNER_PORT,
	type DevBoxCreate,
	type DevBoxSandbox,
	type DevBoxSandboxApi,
} from "../../../lib/sandbox/dev-box-api";
import { BOX_CREDENTIAL_HEADER } from "./box-auth";
import {
	BOX_SCRIPT_INPUT_ENV,
	READ_FILES_SCRIPT,
	REMOVE_FILES_SCRIPT,
} from "./box-scripts";
import type { Box, BoxProvider } from "./boxes";

/** The image's entrypoint. A sandbox does not run it, so the driver does. */
const BOOT_SCRIPT = "/opt/dev/boot.js";
const WAKE_TIMEOUT_MS = 60_000;
const HEALTH_POLL_MS = 100;
const HEALTH_REQUEST_MS = 5_000;
/** A running box is given up only after this many checks, this far apart, got no answer: a busy runner stalls. */
const HEALTH_TRIES = 3;
const HEALTH_RETRY_MS = 2_000;
/** How long a sandbox may take to end, a Drive to detach, or a file call to leave its sandbox. */
const SETTLE_TIMEOUT_MS = 30_000;
const SETTLE_POLL_MS = 500;
/** Between tries of a call that fails while a name or Drive is not free: any failure looks the same from here. */
const RETRY_MS = 5_000;
/** How long a sandbox that mounts a stopped Dev's folder for one read or removal may live. */
const STORAGE_TIMEOUT_MS = 2 * 60_000;
/** Longer than the waits of one wake together: the sandbox to end and the name to free, the health checks, the runner to start. */
const WAKE_BUDGET_MS = 4 * 60_000;
const NO_NETWORK = "deny-all" as const;

const AGENT_ID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
/** The names of Devs' sandboxes in any namespace, for jobs that sweep the project's sandboxes. */
export const DEV_BOX_NAME_PATTERN = new RegExp(
	`^dev-(?:[a-z0-9]+-)?box-${AGENT_ID}$`,
);
const PRODUCTION_BOX = new RegExp(`^dev-box-(${AGENT_ID})$`);
const PRODUCTION_DRIVE = new RegExp(`^dev-agent-(${AGENT_ID})$`);
const ANY_DRIVE = new RegExp(`^dev-(?:[a-z0-9]+-)?agent-${AGENT_ID}$`);

/** Whose sandbox or Drive a name is, for production's names only. Other environments keep their own rows. */
export const productionDevOf = (name: string) =>
	(PRODUCTION_BOX.exec(name) ?? PRODUCTION_DRIVE.exec(name))?.[1];
export const isDevDrive = (name: string) => ANY_DRIVE.test(name);

const runnerOrigin = (sandbox: DevBoxSandbox) =>
	sandbox.domain(DEV_BOX_RUNNER_PORT).replace(/\/$/, "");
const ENDED = ["stopped", "failed", "aborted"];
const ended = (sandbox: DevBoxSandbox) => ENDED.includes(sandbox.status);

const boxFor = (sandbox: DevBoxSandbox, id: string): Box => ({
	id,
	url: runnerOrigin(sandbox),
	...(sandbox.expiresAt ? { expiresAt: sandbox.expiresAt } : {}),
});

const boxIdOf = (sandbox: DevBoxSandbox) => sandbox.tags?.[DEV_BOX_ID_TAG];

function boxOf(sandbox: DevBoxSandbox | null): Box | null {
	const id = sandbox && boxIdOf(sandbox);
	return sandbox?.status === "running" && id ? boxFor(sandbox, id) : null;
}

/** Files under `/agent` only: the sandbox writes any absolute path it is given. */
const toFiles = (files: Record<string, string>) =>
	Object.entries(files).map(([path, content]) => {
		const full = posix.normalize(`/agent/${path}`);
		if (!full.startsWith("/agent/")) {
			throw new Error(`refusing to write ${path} outside /agent`);
		}
		return { path: full, content: Buffer.from(content) };
	});

async function runScript(
	sandbox: DevBoxSandbox,
	script: string,
	input: unknown,
): Promise<string> {
	const done = await sandbox.runCommand({
		cmd: "node",
		args: ["-e", script],
		env: { [BOX_SCRIPT_INPUT_ENV]: JSON.stringify(input) },
		cwd: "/agent",
	});
	if (done.exitCode !== 0) {
		throw new Error(`a script in /agent failed (exit code ${done.exitCode})`);
	}
	return done.stdout();
}

const storageUses = new Map<string, Promise<unknown>>();

/** One Vercel Sandbox per Dev with its Drive at `/agent`. The box's credential is added by the sandbox's proxy and never enters the box. */
export function vercelBoxes(opts: {
	image: string;
	region: string;
	/** The session's ceiling. The idle stop normally ends a box long before it. */
	timeoutMs: number;
	vcpus: number;
	/** The API's routes for boxes. Requests to its host carry the box's credential. */
	boxApiUrl: string;
	/** More headers the sandbox's network proxy adds to requests to the API. */
	apiHeaders?: Record<string, string>;
	/**
	 * Set outside production. Deployments share one Vercel project and previews
	 * copy production's rows, so without it a preview would name a production
	 * Dev's sandbox and Drive.
	 */
	namespace?: string;
	api: DevBoxSandboxApi;
	sleep?: (ms: number) => Promise<void>;
	healthy?: (url: string) => Promise<boolean>;
	now?: () => number;
}): BoxProvider & { boxApiUrl: string } {
	const { api } = opts;
	const scope = opts.namespace ? `${opts.namespace}-` : "";
	const sandboxName = (agentId: string) => `dev-${scope}box-${agentId}`;
	const driveName = (agentId: string) => `dev-${scope}agent-${agentId}`;
	const sleep =
		opts.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
	const healthy =
		opts.healthy ??
		((url) =>
			fetch(`${url}/health`, {
				signal: AbortSignal.timeout(HEALTH_REQUEST_MS),
			}).then(
				(response) => response.ok,
				() => false,
			));
	const now = opts.now ?? Date.now;

	/** Polls until `done` says so. False when it did not in time. */
	async function settled(
		done: () => Promise<boolean>,
		pollMs = SETTLE_POLL_MS,
	) {
		const deadline = now() + SETTLE_TIMEOUT_MS;
		for (;;) {
			if (await done()) return true;
			if (now() >= deadline) return false;
			await sleep(pollMs);
		}
	}

	/**
	 * Stops and deletes the sandbox. A stop returns before the sandbox has ended,
	 * and its name and Drive stay taken until then. Done also when another wake
	 * replaced it meanwhile.
	 */
	async function remove(name: string, sandbox: DevBoxSandbox) {
		if (!ended(sandbox)) await sandbox.stop().catch(() => {});
		const replaced = (current: DevBoxSandbox) =>
			boxIdOf(current) !== boxIdOf(sandbox);
		let replacement = false;
		const stopped = await settled(async () => {
			const current = await api.get(name);
			replacement = current !== null && !ended(current) && replaced(current);
			return !current || ended(current) || replaced(current);
		});
		if (!stopped) throw new Error(`${name} did not stop`);
		// A delete goes by name, so it would end the replacement.
		if (replacement) return;
		await sandbox.delete().catch(async (error: unknown) => {
			const after = await api.get(name);
			if (after && !replaced(after)) throw error;
		});
	}

	/**
	 * Creates the sandbox, trying again while the old one's name or Drive is not
	 * free yet. When another wake took the name, its box is used once it answers.
	 */
	async function created(
		input: DevBoxCreate,
	): Promise<
		{ sandbox: DevBoxSandbox } | { taken: { sandbox: DevBoxSandbox; box: Box } }
	> {
		let failure: unknown;
		let sandbox: DevBoxSandbox | undefined;
		let taken: { sandbox: DevBoxSandbox; box: Box } | undefined;
		await settled(async () => {
			try {
				sandbox = await api.create(input);
				return true;
			} catch (error) {
				failure = error;
			}
			const current = await api.get(input.name);
			const box = boxOf(current);
			if (current && box && (await answers(box.url)))
				taken = { sandbox: current, box };
			return Boolean(taken);
		}, RETRY_MS);
		if (sandbox) return { sandbox };
		if (taken) return { taken };
		throw failure;
	}

	async function answers(url: string) {
		for (let tries = 0; tries < HEALTH_TRIES; tries++) {
			if (await healthy(url)) return true;
			if (tries < HEALTH_TRIES - 1) await sleep(HEALTH_RETRY_MS);
		}
		return false;
	}

	/** Runs `use` against the Dev's folder, in its box or in a sandbox made for the call. One call at a time per Dev here. */
	function withStorage<T>(
		agentId: string,
		use: (sandbox: DevBoxSandbox) => Promise<T>,
	): Promise<T> {
		const before = storageUses.get(agentId) ?? Promise.resolve();
		const run = before.catch(() => {}).then(() => storageUse(agentId, use));
		const held = run.catch(() => {});
		storageUses.set(agentId, held);
		void held.then(() => {
			if (storageUses.get(agentId) === held) storageUses.delete(agentId);
		});
		return run;
	}

	async function storageUse<T>(
		agentId: string,
		use: (sandbox: DevBoxSandbox) => Promise<T>,
	): Promise<T> {
		const name = sandboxName(agentId);
		// The Dev's box is used as it is. Any other sandbox is another call's, or on
		// its way up or down: it is left to end, since its maker stops it.
		let sandbox: DevBoxSandbox | undefined;
		for (let tries = 0; !sandbox; tries++) {
			let current = await api.get(name);
			if (current && !ended(current) && !boxOf(current)) {
				await settled(async () => {
					current = await api.get(name);
					return !current || ended(current) || boxOf(current) !== null;
				});
			}
			if (current && boxOf(current)) return use(current);
			if (current && !ended(current)) {
				throw new Error(`the sandbox of ${agentId} is in use`);
			}
			if (current) await current.delete();
			try {
				sandbox = await api.create({
					name,
					image: opts.image,
					region: opts.region,
					driveName: driveName(agentId),
					timeoutMs: STORAGE_TIMEOUT_MS,
					vcpus: 1,
					networkPolicy: NO_NETWORK,
				});
			} catch (error) {
				// A wake or another call took the name first: wait for it once.
				if (tries > 0) throw error;
			}
		}
		try {
			return await use(sandbox);
		} finally {
			await sandbox.stop().catch(() => {});
		}
	}

	return {
		boxApiUrl: opts.boxApiUrl,
		wakeBudgetMs: WAKE_BUDGET_MS,

		// Only a box whose runner answers: a turn is sent to what this returns.
		async status(agentId) {
			const box = boxOf(await api.get(sandboxName(agentId)));
			return box && (await answers(box.url)) ? box : null;
		},

		async stop(agentId) {
			const sandbox = await api.get(sandboxName(agentId));
			// One with no box tag is a file call's, which stops it itself.
			if (sandbox?.tags?.[DEV_BOX_ID_TAG] && !ended(sandbox)) {
				await sandbox.stop();
			}
		},

		async destroy(agentId) {
			const name = sandboxName(agentId);
			const sandbox = await api.get(name);
			if (sandbox) await remove(name, sandbox);
			// A Drive can only be deleted once no sandbox mounts it, which lags the sandbox's end.
			let failure: unknown;
			const deleted = await settled(
				() =>
					api.deleteDrive(driveName(agentId)).then(
						() => true,
						(error: unknown) => {
							failure = error;
							return false;
						},
					),
				RETRY_MS,
			);
			if (!deleted) throw failure;
		},

		async removeFiles(agentId, paths) {
			if (paths.length === 0) return;
			await withStorage(agentId, (sandbox) =>
				runScript(sandbox, REMOVE_FILES_SCRIPT, paths),
			);
		},

		async readFiles(agentId, paths, maxBytes) {
			return withStorage(
				agentId,
				async (sandbox) =>
					JSON.parse(
						await runScript(sandbox, READ_FILES_SCRIPT, { paths, maxBytes }),
					) as Record<string, string | null>,
			);
		},

		commands(agentId) {
			let current: Promise<DevBoxSandbox> | undefined;
			const running = () => {
				current ??= api.get(sandboxName(agentId)).then((sandbox) => {
					if (!sandbox || !boxOf(sandbox))
						throw new Error(`the box of ${agentId} is not running`);
					return sandbox;
				});
				const pending = current;
				pending.catch(() => {
					if (current === pending) current = undefined;
				});
				return pending;
			};
			return {
				async run({ script, env, detached, timeoutMs }) {
					const sandbox = await running();
					const command = {
						cmd: "node",
						args: ["-e", script],
						env,
						cwd: "/agent",
					};
					if (detached) {
						await sandbox.runCommand({ ...command, detached: true });
						return { exitCode: null, stdout: "", stderr: "" };
					}
					const done = await sandbox.runCommand({
						...command,
						signal: AbortSignal.timeout(timeoutMs),
					});
					const [stdout, stderr] = await Promise.all([
						done.stdout(),
						done.stderr(),
					]);
					return { exitCode: done.exitCode, stdout, stderr };
				},
				async readFile(path, maxBytes) {
					const stream = await (await running()).readFile({ path });
					if (!stream) return null;
					const chunks: Uint8Array[] = [];
					let size = 0;
					for await (const chunk of stream) {
						chunks.push(chunk);
						size += chunk.length;
						if (size > maxBytes) break;
					}
					return Buffer.concat(chunks);
				},
				async writeFile(path, bytes) {
					await (await running()).writeFiles([
						{ path, content: Buffer.from(bytes) },
					]);
				},
			};
		},

		async wake(agentId, { boxId, credential, env, files }) {
			const name = sandboxName(agentId);
			let existing = await api.get(name);
			// Not ended and not a box: a file call's sandbox, which stops by itself in a moment, or one on its way up.
			if (existing && !ended(existing) && !boxOf(existing)) {
				await settled(async () => {
					existing = await api.get(name);
					return !existing || ended(existing) || boxOf(existing) !== null;
				});
			}
			const running = boxOf(existing);
			// Running and tagged is not proof of a runner: a wake can end between the two.
			// Seed files go only into a box this wake makes: in a running one they would replace the Dev's edits.
			if (running && (await answers(running.url))) return running;
			// A stopped sandbox is not persistent and names are unique: replace it.
			if (existing) await remove(name, existing);
			const made = await created({
				name,
				image: opts.image,
				region: opts.region,
				driveName: driveName(agentId),
				boxId,
				timeoutMs: opts.timeoutMs,
				vcpus: opts.vcpus,
				networkPolicy: {
					allow: {
						[new URL(opts.boxApiUrl).host]: [
							{
								transform: [
									{
										headers: {
											...opts.apiHeaders,
											[BOX_CREDENTIAL_HEADER]: credential,
										},
									},
								],
							},
						],
						// "*" with no rules lets every other host through untouched.
						"*": [],
					},
				},
			});
			if ("taken" in made) return made.taken.box;
			const { sandbox } = made;
			// A tagged running sandbox counts as a box, so one whose runner did not come up must not stay.
			try {
				if (files && Object.keys(files).length > 0) {
					await sandbox.writeFiles(toFiles(files));
				}
				await sandbox.runCommand({
					cmd: "node",
					args: [BOOT_SCRIPT],
					env: { ...env, DEV_BOX_ID: boxId },
					cwd: "/agent",
					detached: true,
				});
				const deadline = now() + WAKE_TIMEOUT_MS;
				while (now() < deadline) {
					if (await healthy(runnerOrigin(sandbox)))
						return boxFor(sandbox, boxId);
					await sleep(HEALTH_POLL_MS);
				}
				throw new Error(`the box for ${agentId} did not become healthy`);
			} catch (error) {
				await sandbox.stop().catch(() => {});
				throw error;
			}
		},
	};
}
