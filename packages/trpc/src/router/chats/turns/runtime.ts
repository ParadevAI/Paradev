import {
	createECDH,
	createHash,
	createHmac,
	createPrivateKey,
	createPublicKey,
} from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DevDefinition } from "@superset/dev-runtime/definition";
import { createStepModel } from "@superset/dev-runtime/model/step";
import { DEFAULT_ROLLOVER } from "@superset/dev-runtime/rollover";
import { env } from "../../../env";
import { devBoxSandboxApi } from "../../../lib/sandbox/dev-box-api";
import { armMissedTasks, rearmTasks } from "../tasks/chat-tasks";
import { CHATS_BOX_API_PATH } from "./box-path";
import { type BoxKeys, generateBoxKeys, loadBoxKeys } from "./box-tokens";
import { recoverAfterRestart } from "./cleanup";
import { dockerBoxes } from "./docker-boxes";
import {
	endStaleTurns,
	postDevMessage,
	settleTurn,
	type TurnDeps,
} from "./engine";
import type { FunctionTurnDeps } from "./function-turn";
import { gatewayKey } from "./gateway-key";
import { httpRunner } from "./http-runner";
import { inlineTurnRuns } from "./inline-runs";
import { memoryBoxes, scriptedReply, scriptedRunner } from "./scripted";
import { memorySessionLogs, realtimeSessionLogs } from "./session-logs";
import { gatewaySpeakUp } from "./speak-up";
import { vercelBoxes } from "./vercel-boxes";
import { workflowTaskRuns, workflowTurnRuns } from "./workflow-runs";

const IDLE_TIMEOUT_MS = 10 * 60_000;
const SCRIPTED_THINK_MS = 1_500;

/**
 * Kept on `globalThis`: a development server reloads this module on every
 * edit, and the runs in flight and the boxes' keys must outlive that.
 */
const held = globalThis as typeof globalThis & {
	__chatsTurns?: {
		runtime?: TurnDeps | null;
		keys?: Promise<BoxKeys>;
		rearmed?: boolean;
	};
};
held.__chatsTurns ??= {};
const state = held.__chatsTurns;

const DEV_KEYS_FILE = join(tmpdir(), "paradev-chats-box-keys.json");

/**
 * Development's key pair, kept in a file so boxes woken before a restart of
 * the API still trust it. A deployment loads its pair from its environment.
 */
async function developmentBoxKeys(): Promise<BoxKeys> {
	const saved = await readFile(DEV_KEYS_FILE, "utf8").catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code === "ENOENT") return null;
			throw error;
		},
	);
	if (saved !== null) {
		const { privateKey, publicKey } = JSON.parse(saved) as {
			privateKey: string;
			publicKey: string;
		};
		return await loadBoxKeys(privateKey, publicKey);
	}
	const made = await generateBoxKeys();
	await writeFile(
		DEV_KEYS_FILE,
		JSON.stringify({
			privateKey: made.privateKeyText,
			publicKey: made.publicKeyText,
		}),
		{ mode: 0o600, flag: "wx" },
	);
	return made;
}

function processBoxKeys(): Promise<BoxKeys> {
	state.keys ??= developmentBoxKeys();
	return state.keys;
}

type StepModelKind = "scripted" | "dev" | "gateway";

/**
 * A function turn's model. With no key: the scripted reply where there is no
 * box, else the keyless dev model, which runs tools in the box. With a key:
 * the AI Gateway.
 */
async function stepModel(definition: DevDefinition, kind: StepModelKind) {
	if (kind === "dev") {
		return createStepModel({
			tiers: definition.model.tiers,
			gatewayKey: null,
			faux: { agentDir: join(tmpdir(), "dev-step-faux") },
		});
	}
	if (kind === "scripted") {
		return createStepModel({
			tiers: definition.model.tiers,
			gatewayKey: null,
			script: { reply: scriptedReply },
		});
	}
	return createStepModel({
		modelId: definition.model.id,
		tiers: definition.model.tiers,
		gatewayKey: (await gatewayKey()) ?? null,
	});
}

/**
 * What function turns run on. Runs held in this process keep their sessions'
 * logs here; durable runs keep them on the realtime service.
 */
function functionTurns(opts: {
	inProcess: boolean;
	model: StepModelKind;
	rolloverTokens?: number;
}): FunctionTurnDeps {
	return {
		...(opts.rolloverTokens
			? { rollover: { ...DEFAULT_ROLLOVER, tokens: opts.rolloverTokens } }
			: {}),
		...(opts.inProcess
			? memorySessionLogs()
			: realtimeSessionLogs({
					realtimeUrl: env.REALTIME_URL,
					secret: env.AGENT_SESSION_SECRET,
				})),
		model: (definition) => stepModel(definition, opts.model),
		apiUrl: new URL(CHATS_BOX_API_PATH, env.NEXT_PUBLIC_API_URL).toString(),
	};
}

/** Development's runtime: turns run in this process against a scripted model. */
function scriptedRuntime(): TurnDeps {
	const deps: TurnDeps = {
		boxes: memoryBoxes(),
		runner: scriptedRunner(
			{
				reply: (turn, text) => postDevMessage(turn, { text, endsTurn: true }),
				settle: (turn, result) => settleTurn(deps, turn, result),
			},
			{ thinkMs: SCRIPTED_THINK_MS },
		),
		turnRuns: inlineTurnRuns(() => deps),
		boxKeys: processBoxKeys,
		boxApiUrl: "",
		fauxModel: true,
		greets: true,
		idleTimeoutMs: IDLE_TIMEOUT_MS,
		functionTurns: functionTurns({ inProcess: true, model: "scripted" }),
	};
	return deps;
}

const BOX_IMAGE = "paradev-dev-box:dev";

/**
 * Development with `CHATS_BOX_DRIVER=docker`: each Dev runs in a local
 * container from the box image (`bun run image:build` in
 * packages/chats-runner), with the real runner inside. With
 * `CHATS_TURN_RUNS=workflow` its turns are workflow runs, as in a deployment.
 */
function dockerRuntime(): TurnDeps {
	const api = new URL(env.NEXT_PUBLIC_API_URL);
	api.hostname = "host.docker.internal";
	api.pathname = CHATS_BOX_API_PATH;
	const boxes = dockerBoxes({
		image: BOX_IMAGE,
		upstreamUrl: api.toString(),
	});
	const durable = process.env.CHATS_TURN_RUNS === "workflow";
	const deps: TurnDeps = {
		boxes,
		runner: httpRunner(processBoxKeys),
		turnRuns: durable
			? workflowTurnRuns(IDLE_TIMEOUT_MS)
			: inlineTurnRuns(() => deps),
		...(durable ? { taskRuns: workflowTaskRuns() } : {}),
		boxKeys: processBoxKeys,
		boxApiUrl: boxes.boxApiUrl,
		fauxModel: !env.VERCEL_AI_GATEWAY_KEY,
		speakUp: env.VERCEL_AI_GATEWAY_KEY
			? gatewaySpeakUp(env.VERCEL_AI_GATEWAY_KEY)
			: undefined,
		greets: true,
		idleTimeoutMs: IDLE_TIMEOUT_MS,
		functionTurns: functionTurns({
			inProcess: !durable,
			model: env.VERCEL_AI_GATEWAY_KEY ? "gateway" : "dev",
			rolloverTokens: env.DEV_ROLLOVER_TOKENS,
		}),
	};
	return deps;
}

/** Sandboxes and their Drives share a region. It is also where the API runs. */
const BOX_REGION = "iad1";
/** A box's session ceiling. The idle stop ends a box long before; this bounds one that was never stopped. */
const BOX_TIMEOUT_MS = 5 * 60 * 60_000;
const BOX_VCPUS = 1;

/** A key as the environment holds it: the PEM, or the PEM in base64 so it fits on one line. */
const pem = (value: string) =>
	value.includes("BEGIN")
		? value
		: Buffer.from(value, "base64").toString("utf8");

/** One per preview or machine: they share a project, and their databases can hold the same Dev. */
const namespaceOf = (api: URL) =>
	`${env.VERCEL_ENV ?? "local"}${createHash("sha256").update(api.host).digest("hex").slice(0, 8)}`;

/** Previews have no box key secrets: one pair, derived from a secret they share. */
function previewBoxKeys(secret: string) {
	const d = createHmac("sha256", secret).update("chats-box-preview").digest();
	const ecdh = createECDH("prime256v1");
	ecdh.setPrivateKey(d);
	const point = ecdh.getPublicKey();
	const key = createPrivateKey({
		key: {
			kty: "EC",
			crv: "P-256",
			d: d.toString("base64url"),
			x: point.subarray(1, 33).toString("base64url"),
			y: point.subarray(33).toString("base64url"),
		},
		format: "jwk",
	});
	return {
		privateKey: key.export({ type: "pkcs8", format: "pem" }).toString(),
		publicKey: createPublicKey(key)
			.export({ type: "spki", format: "pem" })
			.toString(),
	};
}

/**
 * A deployment's runtime: each Dev in a Vercel Sandbox with its Drive, turns
 * and tasks' times as workflow runs. Null until the deployment has the box
 * image and the boxes' key pair.
 */
function vercelRuntime(): TurnDeps | null {
	const image =
		process.env.VERCEL_ENV === "preview"
			? "paradev-dev-box:f86dd322b8e5"
			: env.CHATS_BOX_IMAGE;
	const preview =
		process.env.VERCEL_ENV === "preview"
			? previewBoxKeys(env.AGENT_SESSION_SECRET)
			: null;
	const privateKey = preview?.privateKey ?? env.CHATS_BOX_PRIVATE_KEY;
	const publicKey = preview?.publicKey ?? env.CHATS_BOX_PUBLIC_KEY;
	if (!image || !privateKey || !publicKey) return null;
	const api = new URL(env.SANDBOX_API_URL ?? env.NEXT_PUBLIC_API_URL);
	api.pathname = CHATS_BOX_API_PATH;
	const boxes = vercelBoxes({
		image,
		region: BOX_REGION,
		timeoutMs: BOX_TIMEOUT_MS,
		vcpus: BOX_VCPUS,
		boxApiUrl: api.toString(),
		namespace: env.VERCEL_ENV === "production" ? undefined : namespaceOf(api),
		api: devBoxSandboxApi(),
	});
	let keys: Promise<BoxKeys> | undefined;
	const boxKeys = () => {
		keys ??= loadBoxKeys(pem(privateKey), pem(publicKey));
		return keys;
	};
	return {
		boxes,
		runner: httpRunner(boxKeys),
		turnRuns: workflowTurnRuns(IDLE_TIMEOUT_MS),
		// The job that sweeps tasks runs in production only.
		taskRuns: workflowTaskRuns(env.VERCEL_ENV === "production"),
		boxKeys,
		boxApiUrl: boxes.boxApiUrl,
		fauxModel: false,
		speakUp: gatewaySpeakUp(gatewayKey),
		greets: true,
		idleTimeoutMs: IDLE_TIMEOUT_MS,
		functionTurns: functionTurns({ inProcess: false, model: "gateway" }),
	};
}

/**
 * What runs Devs' turns here, or null where nothing does. Local development
 * runs them in this process, scripted or in Docker. `CHATS_BOX_DRIVER=vercel`
 * there, and every deployment, use sandboxes and workflow runs.
 */
export function chatsTurnRuntime(): TurnDeps | null {
	if (state.runtime === undefined) {
		const driver = process.env.CHATS_BOX_DRIVER;
		const inProcess = env.NODE_ENV === "development" && driver !== "vercel";
		const deployed = Boolean(env.VERCEL_ENV) || driver === "vercel";
		state.runtime = !inProcess
			? deployed
				? vercelRuntime()
				: null
			: driver === "docker"
				? dockerRuntime()
				: scriptedRuntime();
		// Only runs held in this process are lost with it. Workflow runs go on.
		if (state.runtime && !state.runtime.taskRuns) {
			void recoverAfterRestart(state.runtime).catch((error: unknown) =>
				console.error("[chats] turns were not recovered:", error),
			);
		} else if (state.runtime && env.NODE_ENV === "development") {
			// A local workflow world can lose its runs with the machine; no scheduled sweep runs here.
			void endStaleTurns(state.runtime).catch((error: unknown) =>
				console.error("[chats] queued turns were not picked up:", error),
			);
		}
	}
	return state.runtime;
}

/** Tasks with a time still to come get their runs again, once per process. */
export function rearmChatTasks() {
	const runtime = chatsTurnRuntime();
	// Workflow runs keep their own time: only timers in this process need arming again.
	if (!runtime || runtime.taskRuns || state.rearmed) return;
	state.rearmed = true;
	rearmTasks(runtime).catch((error: unknown) =>
		console.error("[chats] tasks were not re-armed:", error),
	);
}

/**
 * For a schedule: tasks whose durable run is missing get one, and turns
 * whose run was lost are ended.
 */
export async function armMissedChatTasks() {
	const runtime = chatsTurnRuntime();
	if (!runtime) return { handled: 0, failed: 0, lostTurns: 0 };
	const lostTurns = await endStaleTurns(runtime);
	const result = { ...(await armMissedTasks(runtime)), lostTurns };
	if (result.failed > 0) {
		throw new Error(
			`${result.failed} tasks were not handled, ${result.handled} were`,
		);
	}
	return result;
}

/** Replaces the runtime, for tests. */
export function setChatsTurnRuntime(next: TurnDeps | null) {
	state.runtime = next;
}
