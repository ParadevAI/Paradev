import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { SelectEnvironmentBuild } from "@superset/db/schema";
import { BUILD_ERRORS } from "@superset/shared/sandbox/build-errors";
import { APIError, Drive, Sandbox } from "@vercel/sandbox";
import * as workflow from "workflow";
import { FatalError } from "workflow";
import { stub } from "../../../../test/stub";
import * as resolveEnvironmentModule from "../../../router/environment/resolve-environment";
import * as plan from "../../billing/plan";
import { controlSink } from "../../control-log";
import * as featureFlags from "../../feature-flags";
import { TIMED_OUT_EXIT_CODE } from "../build-command";
import * as credentials from "../credentials";
import * as repoHooks from "../repo-hooks";
import * as repositories from "../repositories";
import { TEMPLATE_LAYOUT_SCRIPT } from "../template-drive";
import * as vercel from "../vercel";
import * as steps from "./build-steps";
import { templateBoxName } from "./environment-build";
import { BUILD_LIMIT_MESSAGE, BUILD_LIMIT_MS } from "./limits";
import * as store from "./store";

const ENVIRONMENT_ID = "00000000-0000-0000-0000-0000000000e1";
const BUILD_ID = "00000000-0000-0000-0000-0000000000b1";
const BOX = "envb-000000000000000000000000";
const COMMIT = "a".repeat(40);
const CHECKOUT_MS = 1_000;
const STOP_MS = 3_000;
const MAX_ATTEMPTS = 4;

function makeBuild(
	overrides: Partial<SelectEnvironmentBuild> = {},
): SelectEnvironmentBuild {
	return {
		id: BUILD_ID,
		environmentId: ENVIRONMENT_ID,
		organizationId: "org",
		status: "running",
		trigger: "manual",
		kind: "incremental",
		repositoryIds: ["repo"],
		primaryRepositoryId: "repo",
		commitSha: null,
		goldenRef: null,
		providerSandboxId: null,
		providerSessionIds: [],
		workflowRunId: null,
		error: null,
		startedAt: new Date(0),
		finishedAt: null,
		goldenDeletedAt: null,
		templateDrive: null,
		templateDeletedAt: null,
		...overrides,
	};
}

type Environment = NonNullable<
	Awaited<ReturnType<typeof store.loadBuild>>
>["environment"];

function makeEnvironment(sourceKind: "fork" | "image"): Environment {
	return {
		id: ENVIRONMENT_ID,
		organizationId: "org",
		sourceKind,
		sourceRef: sourceKind === "fork" ? "env-old" : "superset-image",
		region: "iad1",
		version: 1,
	} as unknown as Environment;
}

interface Command {
	startedAt: number;
	durationMs: number;
	exitCode: number;
	output: string;
}

let now: number;
let layoutHangs = false;
const timers: { until: number; resolve: () => void }[] = [];
let ticking = false;
function fireEarliest() {
	if (ticking) return;
	ticking = true;
	setImmediate(() => {
		ticking = false;
		timers.sort((a, b) => a.until - b.until);
		const timer = timers.shift();
		if (!timer) return;
		now = Math.max(now, timer.until);
		timer.resolve();
		fireEarliest();
	});
}
let environment: Environment;
let build: SelectEnvironmentBuild;
let calls: string[];
let boxesCreated: number;
let boxes: Set<string>;
let commands: Map<string, Command>;
let stoppedAt: Map<string, number>;
let templateInstall: Partial<typeof install> | null;
let activatedAt: number | null;
let install: { durationMs: number; exitCode: number; output: string };
let failNext: Partial<Record<string, number>>;
let swapAllowed: boolean;
let rootDiskAgents: string;
let goldens: Array<{
	id: string;
	goldenRef: string;
	templateDrive?: string;
}>;
let deleteFails: Set<string>;
let deleteRefused: boolean;
let goldensDeleted: string[];
let drivesDeleted: string[];
let driveStaysAttached: boolean;

function failOnce(name: string): void {
	const left = failNext[name] ?? 0;
	if (left > 0) {
		failNext[name] = left - 1;
		throw new Error(`${name} lost its answer`);
	}
}

const notFound = () => new APIError(new Response(null, { status: 404 }));
const madeBox = (name: string) => ({
	currentSession: () => ({ sessionId: `sess-${name}` }),
});

stub(Sandbox, {
	get: async ({ name }: { name: string }) => {
		if (!boxes.has(name)) throw notFound();
		return {};
	},
	fork: async ({ name }: { name: string }) => {
		boxes.add(name);
		boxesCreated++;
		calls.push("create");
		failOnce("fork");
		return madeBox(name);
	},
	create: async ({ name }: { name: string }) => {
		failOnce("createImage");
		boxes.add(name);
		boxesCreated++;
		calls.push(`create:image:${name}`);
		return madeBox(name);
	},
});

const GIB = 1024 ** 3;
stub(plan, { organizationWorkspaceDriveBytes: async () => 50 * GIB });

let currentTpl: string | null = null;
const drives: string[] = [];
stub(Drive, {
	getOrCreate: async ({
		name,
		maxSize,
	}: {
		name: string;
		maxSize?: number;
	}) => {
		drives.push(`empty:${name}${maxSize ? ` of ${maxSize / GIB} GiB` : ""}`);
		return {};
	},
	get: async ({ name }: { name: string }) => {
		if (name !== currentTpl) throw notFound();
		return {
			fork: async ({ name: into }: { name: string }) => {
				drives.push(`fork:${name}->${into}`);
			},
		};
	},
});

stub(vercel, {
	startBuildCommand: async ({
		name,
		key,
		timeoutSeconds,
		inOverlay,
	}: {
		name: string;
		key: string;
		timeoutSeconds: number;
		inOverlay?: boolean;
	}) => {
		calls.push(`start:${key}${inOverlay ? ":overlay" : ""}`);
		if (commands.has(`${name}:${key}`)) return;
		const spec =
			key === "checkout"
				? { durationMs: CHECKOUT_MS, exitCode: 0, output: COMMIT }
				: inOverlay && templateInstall
					? { ...install, ...templateInstall }
					: install;
		const timedOut = spec.durationMs > timeoutSeconds * 1000;
		commands.set(`${name}:${key}`, {
			startedAt: now,
			durationMs: timedOut ? timeoutSeconds * 1000 : spec.durationMs,
			exitCode: timedOut ? TIMED_OUT_EXIT_CODE : spec.exitCode,
			output: spec.output,
		});
	},
	readBuildCommand: async ({ name, key }: { name: string; key: string }) => {
		failOnce("read");
		const command = commands.get(`${name}:${key}`);
		if (!command) throw new Error(`${key} never started`);
		const done = now - command.startedAt >= command.durationMs;
		return { exitCode: done ? command.exitCode : null, tail: command.output };
	},
	buildBoxRootDiskAgents: async () => rootDiskAgents,
	runAsRoot: async (name: string, script: string) => {
		if (script === TEMPLATE_LAYOUT_SCRIPT) {
			calls.push("layout");
			if (layoutHangs) await new Promise(() => {});
			return;
		}
		calls.push("seal");
		if ((failNext.seal ?? 0) > 0) {
			failNext.seal = (failNext.seal ?? 0) - 1;
			throw new Error(`${name} exited 1: seal-stderr`);
		}
	},
	waitForDriveDetached: async () => {
		const stopped = stoppedAt.get(`${BOX}-tpl`);
		if (stopped !== undefined && now - stopped < STOP_MS) {
			await workflow.sleep(stopped + STOP_MS - now);
		}
		return !driveStaysAttached;
	},
	deleteDrive: async (name: string) => {
		drivesDeleted.push(name);
		return true;
	},
	buildBoxSnapshotId: async () => "snap-before",
	stopBuildBox: async (name: string) => {
		calls.push("stop");
		if (!stoppedAt.has(name)) stoppedAt.set(name, now);
	},
	buildBoxStopped: async (name: string) =>
		now - (stoppedAt.get(name) ?? now) >= STOP_MS && stoppedAt.has(name),
	buildBoxSnapshotTaken: async (name: string) =>
		now - (stoppedAt.get(name) ?? now) >= STOP_MS && stoppedAt.has(name),
	deleteSandbox: async (
		name: string,
		options?: { beforeDelete?: (sessionId: string) => Promise<unknown> },
	) => {
		if (deleteFails.has(name)) throw new Error(`could not delete ${name}`);
		if (deleteRefused) return false;
		if (!boxes.has(name)) return true;
		await options?.beforeDelete?.(`sess-${name}`).catch(() => {});
		calls.push(`delete:${name}`);
		return boxes.delete(name);
	},
});

stub(store, {
	newWorkspaceTemplate: async () => currentTpl,
	loadBuild: async () => ({ build, environment }),
	recordBuildSandbox: async (_id: string, providerSandboxId: string) => {
		build = { ...build, providerSandboxId };
	},
	recordBuildSession: async (_id: string, sessionId: string) => {
		failOnce("recordSession");
		if (!build.providerSessionIds.includes(sessionId)) {
			build = {
				...build,
				providerSessionIds: [...build.providerSessionIds, sessionId],
			};
		}
	},
	recordBuildCommit: async (_id: string, commitSha: string) => {
		build = { ...build, commitSha };
	},
	failBuild: async (_id: string, error: string) => {
		if (build.status !== "running") return false;
		build = { ...build, status: "failed", error };
		return true;
	},
	succeedBuild: async ({
		goldenRef,
		templateDrive,
	}: {
		goldenRef: string;
		templateDrive: string | null;
	}) => {
		if (!swapAllowed) return false;
		calls.push("activate");
		activatedAt = now;
		build = {
			...build,
			status: "succeeded",
			goldenRef,
			templateDrive,
		};
		failOnce("activate");
		return true;
	},
	undeletedGoldens: async () => goldens,
	markGoldenDeleted: async (id: string) => {
		goldensDeleted.push(id);
	},
	markTemplateDeleted: async () => {
		build = { ...build, templateDeletedAt: new Date(now) };
	},
	markBuildFresh: async () => {
		calls.push("fresh");
		build = { ...build, kind: "fresh" };
		return true;
	},
});
stub(repositories, {
	loadRepositories: async () => [
		{
			id: "repo",
			owner: "acme",
			name: "web",
			fullName: "acme/web",
			defaultBranch: "main",
		},
	],
	installationTokenFor: async () => null,
});
stub(repoHooks, {
	environmentHooks: async () => ({ install: { commands: ["bun install"] } }),
});
stub(featureFlags, { organizationFlagEnabled: async () => false });
stub(resolveEnvironmentModule, { resolveEnvironment: async () => null });
stub(credentials, {
	deriveSandboxCredentials: async () => ({
		networkPolicy: "allow-all",
		managedEnv: {},
		files: [],
	}),
});

let logged: Array<[string, Record<string, unknown>]>;
stub(
	controlSink,
	Object.fromEntries(
		(["info", "warn", "error"] as const).map((level) => [
			level,
			(event: string, attributes: Record<string, unknown>) =>
				logged.push([event, attributes]),
		]),
	),
);

stub(workflow, {
	// Sleeps end in time order, each once nothing else can run.
	sleep: (ms: number) =>
		new Promise<void>((resolve) => {
			timers.push({ until: now + ms, resolve });
			fireEarliest();
		}),
});

// The runtime retries a step that throws anything but a FatalError.
const realSteps = { ...steps } as Record<
	string,
	(...args: unknown[]) => unknown
>;
stub(
	steps,
	Object.fromEntries(
		Object.entries(realSteps).map(([name, step]) => [
			name,
			async (...args: unknown[]) => {
				for (let attempt = 1; ; attempt++) {
					try {
						return await step(...args);
					} catch (error) {
						if (FatalError.is(error)) throw error;
						if (attempt === MAX_ATTEMPTS) {
							throw new FatalError(
								`Step failed after ${MAX_ATTEMPTS} retries: ${(error as Error).message}`,
							);
						}
					}
				}
			},
		]),
	),
);

const { environmentBuildWorkflow } = await import("./build-workflow");

beforeEach(() => {
	now = 1_000_000;
	timers.length = 0;
	layoutHangs = false;
	spyOn(Date, "now").mockImplementation(() => now);
	environment = makeEnvironment("fork");
	build = makeBuild();
	calls = [];
	boxesCreated = 0;
	boxes = new Set();
	commands = new Map();
	stoppedAt = new Map();
	templateInstall = null;
	activatedAt = null;
	install = { durationMs: 60_000, exitCode: 0, output: "installed" };
	failNext = {};
	swapAllowed = true;
	rootDiskAgents = "";
	goldens = [];
	deleteFails = new Set();
	deleteRefused = false;
	goldensDeleted = [];
	currentTpl = null;
	drives.length = 0;
	drivesDeleted = [];
	driveStaysAttached = false;
	logged = [];
});

afterEach(() => {
	(Date.now as unknown as { mockRestore: () => void }).mockRestore();
});

describe("environmentBuildWorkflow", () => {
	test("forks the golden, runs [install] on the box, snapshots and activates", async () => {
		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
		expect(calls).toEqual([
			"create",
			"start:checkout",
			"start:install",
			"stop",
			"activate",
		]);
		expect(build).toMatchObject({
			status: "succeeded",
			goldenRef: BOX,
			commitSha: COMMIT,
		});
	});

	test("an [install] far past the old 285 s budget still succeeds", async () => {
		install = { ...install, durationMs: 8 * 60_000 };
		const started = now;
		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
		expect(now - started).toBeGreaterThan(8 * 60_000);
	});

	test("an [install] that fails keeps the golden, deletes the box and touches no template box", async () => {
		install = { durationMs: 5_000, exitCode: 2, output: "boom" };
		deleteFails.add(`${BOX}-tpl`);
		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("failed");
		expect(build.error).toBe("[install] exited with 2:\nboom");
		expect(calls).not.toContain("stop");
		expect(calls.at(-1)).toBe(`delete:${BOX}`);
		expect(logged.filter(([event]) => event === "build.failed")).toEqual([
			[
				"build.failed",
				expect.objectContaining({
					"log.source": "control",
					"environment_build.id": BUILD_ID,
					"build.reason": "[install] failed",
				}),
			],
		]);
		expect(JSON.stringify(logged)).not.toContain("boom");
	});

	test("a lost answer is retried without a second box or a second swap", async () => {
		failNext = { fork: 1, read: 2, activate: 1 };
		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
		expect(boxesCreated).toBe(1);
		expect(calls.filter((call) => call === "activate")).toHaveLength(1);
		expect(build.status).toBe("succeeded");
	});

	test("an [install] that outlasts the build limit is stopped with a clear reason", async () => {
		install = { ...install, durationMs: BUILD_LIMIT_MS * 2 };
		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("failed");
		expect(build.error).toBe(BUILD_LIMIT_MESSAGE);
		expect(calls.at(-1)).toBe(`delete:${BOX}`);
	});

	test("a step that keeps failing ends in one cleanup", async () => {
		failNext = { read: MAX_ATTEMPTS };
		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("failed");
		expect(build.error).toBe(
			`Step failed after ${MAX_ATTEMPTS} retries: read lost its answer`,
		);
		expect(logged.filter(([event]) => event === "build.failed")).toEqual([
			[
				"build.failed",
				expect.objectContaining({
					"build.reason": "The build stopped unexpectedly",
				}),
			],
		]);
		expect(JSON.stringify(logged)).not.toContain("lost its answer");
		expect(boxes.size).toBe(0);
		expect(calls.filter((call) => call.startsWith("delete"))).toHaveLength(1);
	});

	test("a build marked failed meanwhile stops at its next step", async () => {
		const read = vercel.readBuildCommand;
		spyOn(vercel, "readBuildCommand").mockImplementationOnce(async (args) => {
			build = { ...build, status: "failed", error: "Cancelled" };
			return read(args);
		});
		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("failed");
		expect(build.error).toBe("Cancelled");
		expect(calls).not.toContain("start:install");
		expect(calls.at(-1)).toBe(`delete:${BOX}`);
	});

	test("an environment that moved meanwhile keeps its golden", async () => {
		swapAllowed = false;
		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("failed");
		expect(build.error).toBe(
			"The environment changed during the build; its current snapshot was kept",
		);
		expect(calls.at(-1)).toBe(`delete:${BOX}`);
	});

	test("a finished build is skipped", async () => {
		build = makeBuild({ status: "succeeded" });
		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("skipped");
		expect(calls).toEqual([]);
	});

	test("an environment with no golden is built from the image", async () => {
		environment = makeEnvironment("image");
		build = makeBuild({ kind: "fresh" });
		rootDiskAgents = "/opt/codex";
		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
		expect(calls[0]).toBe(`create:image:${BOX}-fresh`);
		expect(calls).not.toContain("fresh");
		expect(build.goldenRef).toBe(`${BOX}-fresh`);
	});

	test("a fork with agent CLIs on its disk is rebuilt from the image", async () => {
		rootDiskAgents = "/opt/codex\n/opt/pdev";

		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
		expect(calls.slice(0, 5)).toEqual([
			"create",
			"fresh",
			`delete:${BOX}`,
			`create:image:${BOX}-fresh`,
			"start:checkout",
		]);
		expect(build).toMatchObject({
			status: "succeeded",
			kind: "fresh",
			goldenRef: `${BOX}-fresh`,
			providerSandboxId: `${BOX}-fresh`,
		});
	});

	test("a clean fork stays incremental", async () => {
		expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
		expect(calls).not.toContain("fresh");
		expect(build.kind).toBe("incremental");
	});

	describe("a version-2 environment", () => {
		const TEMPLATE = "tpl-00000000-00000000-sfo1";
		beforeEach(() => {
			environment = { ...environment, region: "sfo1", version: 2 };
			currentTpl = "tpl-saved000-00000000-sfo1";
		});

		test("writes a template drive from the image beside the golden, and activates only once the template's builder let go of the drive", async () => {
			templateInstall = { durationMs: install.durationMs + 120_000 };
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
			const template = [
				`create:image:${BOX}-tpl`,
				"layout",
				"start:checkout:overlay",
				"start:install:overlay",
				"seal",
			];
			expect(calls.filter((call) => template.includes(call))).toEqual(template);
			expect(calls.filter((call) => call.startsWith("start:"))).toContain(
				"start:install",
			);
			expect(calls.at(-1)).toBe("activate");
			const templateStopped = stoppedAt.get(`${BOX}-tpl`) ?? Infinity;
			expect((activatedAt ?? 0) - templateStopped).toBeGreaterThanOrEqual(
				STOP_MS,
			);
			expect(build).toMatchObject({
				status: "succeeded",
				templateDrive: TEMPLATE,
				goldenRef: BOX,
			});
		});

		test("an incremental build's template forks the current golden's, so what was saved stays; a fresh build starts it empty at the plan's drive size", async () => {
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
			expect(drives).toEqual([`fork:${currentTpl}->${TEMPLATE}`]);
			drives.length = 0;
			boxes.clear();
			build = makeBuild({ kind: "fresh" });
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
			expect(drives).toEqual([`empty:${TEMPLATE} of 50 GiB`]);
		});

		test("a failed build keeps the session of every box it made, the fork it threw away too; a lost record fails nothing", async () => {
			rootDiskAgents = "/opt/codex";
			install = { durationMs: 5_000, exitCode: 2, output: "boom" };
			failNext = { recordSession: 1 };
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("failed");
			expect(build.error).toBe("[install] exited with 2:\nboom");
			expect(boxes.size).toBe(0);
			expect([...build.providerSessionIds].sort()).toEqual([
				`sess-${BOX}`,
				`sess-${BOX}-fresh`,
				`sess-${BOX}-tpl`,
			]);
		});

		test("an incremental build on a golden with no template fails before it makes a box, rather than activating a golden without one", async () => {
			currentTpl = null;
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("failed");
			expect(build).toMatchObject({
				status: "failed",
				error: BUILD_ERRORS.noTemplateToBuildOn,
				templateDrive: null,
			});
			expect(calls).not.toContain("create");
			expect(calls).not.toContain("activate");
			expect(drives).toEqual([]);
			expect(logged.map(([event]) => event)).toContain(
				"build.template_skipped",
			);
		});

		test("a template and a golden that each take most of the build limit both finish", async () => {
			install = { ...install, durationMs: BUILD_LIMIT_MS * 0.6 };
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
			expect(build).toMatchObject({ templateDrive: TEMPLATE, goldenRef: BOX });
		});

		test("a template builder that cannot be made, or a seal that keeps failing, fails the build: the template and the new golden go, the current one stays", async () => {
			for (const step of ["createImage", "seal"]) {
				build = makeBuild();
				boxes = new Set();
				calls = [];
				drivesDeleted = [];
				failNext = { [step]: MAX_ATTEMPTS };
				logged = [];
				expect(await environmentBuildWorkflow(BUILD_ID)).toBe("failed");
				expect(
					logged.filter(([event]) => event === "build.template_dropped"),
				).toEqual([
					[
						"build.template_dropped",
						expect.objectContaining({
							"build.reason": "The build stopped unexpectedly",
						}),
					],
				]);
				expect(JSON.stringify(logged)).not.toContain("seal-stderr");
				expect(boxes.has(`${BOX}-tpl`)).toBe(false);
				expect(boxes.has(BOX)).toBe(false);
				expect(drivesDeleted).toContain(TEMPLATE);
				expect(calls).not.toContain("activate");
				expect(build).toMatchObject({
					status: "failed",
					error: BUILD_ERRORS.templateFailed,
					templateDrive: null,
				});
			}
		});

		test("a template whose [install] fails keeps its output on the failed build, and out of the log", async () => {
			templateInstall = { exitCode: 1, output: "tpl-boom" };
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("failed");
			expect(calls).not.toContain("activate");
			expect(build.error).toBe(
				`${BUILD_ERRORS.templateFailed}:\n[install] exited with 1:\ntpl-boom`,
			);
			expect(
				logged.filter(([event]) => event === "build.template_dropped"),
			).toEqual([
				[
					"build.template_dropped",
					expect.objectContaining({ "build.reason": "[install] failed" }),
				],
			]);
			expect(logged.filter(([event]) => event === "build.failed")).toEqual([
				[
					"build.failed",
					expect.objectContaining({
						"build.reason": BUILD_ERRORS.templateFailed,
					}),
				],
			]);
			expect(JSON.stringify(logged)).not.toContain("tpl-boom");
		});

		test("a template whose drive is still attached after its builder stopped fails the build", async () => {
			driveStaysAttached = true;
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("failed");
			expect(boxes.has(`${BOX}-tpl`)).toBe(false);
			expect(calls).not.toContain("activate");
			expect(build.error).toBe(BUILD_ERRORS.templateFailed);
		});

		test("a template that hangs fails the build at the build limit, even when its drop fails", async () => {
			layoutHangs = true;
			deleteFails.add(`${BOX}-tpl`);
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("failed");
			expect(activatedAt).toBeNull();
			expect(build.error).toBe(BUILD_ERRORS.timeLimit);
		});

		test("a version-1 environment makes no template", async () => {
			environment = { ...environment, version: 1 };
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
			expect(calls).not.toContain("layout");
			expect(build.templateDrive).toBeNull();
		});

		test("outside sfo1 the template is made in the environment's own region", async () => {
			environment = { ...environment, region: "iad1" };
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
			expect(calls).toContain("layout");
			expect(build.templateDrive).toMatch(/^tpl-[0-9a-f]{8}-[0-9a-f]{8}-iad1$/);
		});
	});

	describe("old goldens", () => {
		const fourGoldens = () => [
			{ id: "b4", goldenRef: "env-new" },
			{ id: "b3", goldenRef: "env-old" },
			{ id: "b2", goldenRef: "env-older" },
			{ id: "b1", goldenRef: "env-oldest" },
		];

		beforeEach(() => {
			environment = { ...environment, sourceRef: "env-new" };
			goldens = fourGoldens();
			for (const golden of goldens) boxes.add(golden.goldenRef);
		});

		test("a build deletes the golden past the three it keeps, last", async () => {
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
			expect(goldensDeleted).toEqual(["b1"]);
			expect(calls.slice(-2)).toEqual(["activate", "delete:env-oldest"]);
		});

		test("a deleted golden takes its template box and drive with it", async () => {
			goldens = fourGoldens().map((golden) => ({
				...golden,
				templateDrive: `tpl-${golden.id}`,
			}));
			boxes.add(templateBoxName("b1"));
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
			expect(boxes.has(templateBoxName("b1"))).toBe(false);
			expect(drivesDeleted).toEqual(["tpl-b1"]);
		});

		test("a failed delete is not marked and does not fail the build", async () => {
			deleteFails = new Set(["env-oldest"]);
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
			expect(goldensDeleted).toEqual([]);
			expect(build.status).toBe("succeeded");
		});

		test("a refused delete leaves the golden unmarked", async () => {
			deleteRefused = true;
			expect(await environmentBuildWorkflow(BUILD_ID)).toBe("succeeded");
			expect(goldensDeleted).toEqual([]);
			expect(boxes.has("env-oldest")).toBe(true);
		});
	});
});
