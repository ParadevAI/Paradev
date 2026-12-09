import { posix } from "node:path";
import {
	DEV_BOX_ID_TAG,
	DEV_BOX_RUNNER_PORT,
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
/** How long a sandbox that mounts a stopped Dev's folder for one read or removal may live. */
const STORAGE_TIMEOUT_MS = 2 * 60_000;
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

function boxOf(sandbox: DevBoxSandbox | null): Box | null {
	const id = sandbox?.tags?.[DEV_BOX_ID_TAG];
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

/**
 * Production boxes: one Vercel Sandbox per Dev, named after it, from the box
 * image, with the Dev's Drive mounted at `/agent`. A box reaches the internet
 * and the API. The sandbox's network proxy adds the box's credential to
 * requests to the API's host only, so the credential never enters the box.
 * Secrets go to the runner's process env, never into the sandbox's config.
 */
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
			fetch(`${url}/health`).then(
				(response) => response.ok,
				() => false,
			));
	const now = opts.now ?? Date.now;

	/**
	 * Runs `use` against the Dev's folder: in its running sandbox as it is, else
	 * in one that mounts the Drive for this call and stops after. One at a time
	 * per Dev here: two would both make the sandbox, or one would stop it under
	 * the other.
	 */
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
		const existing = await api.get(name);
		if (existing?.status === "running") return use(existing);
		// One that is starting or stopping is left to finish.
		if (existing && ended(existing)) await existing.delete();
		let sandbox: DevBoxSandbox;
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
			// A wake or another instance made it first.
			const made = await api.get(name);
			if (made?.status === "running") return use(made);
			throw error;
		}
		try {
			return await use(sandbox);
		} finally {
			await sandbox.stop().catch(() => {});
		}
	}

	return {
		boxApiUrl: opts.boxApiUrl,

		status: async (agentId) => boxOf(await api.get(sandboxName(agentId))),

		async stop(agentId) {
			const sandbox = await api.get(sandboxName(agentId));
			if (sandbox && !ended(sandbox)) await sandbox.stop();
		},

		async destroy(agentId) {
			const sandbox = await api.get(sandboxName(agentId));
			if (sandbox) {
				if (!ended(sandbox)) await sandbox.stop();
				await sandbox.delete();
			}
			// A Drive can only be deleted once no sandbox mounts it.
			await api.deleteDrive(driveName(agentId));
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

		async wake(agentId, { boxId, credential, env, files }) {
			const name = sandboxName(agentId);
			const existing = await api.get(name);
			const running = boxOf(existing);
			// Running and tagged is not proof of a runner: a wake can end between the two.
			if (running && (await healthy(running.url))) return running;
			// A stopped sandbox is not persistent and names are unique: replace it.
			if (existing) {
				if (!ended(existing)) await existing.stop().catch(() => {});
				await existing.delete();
			}
			const sandbox = await api.create({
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
