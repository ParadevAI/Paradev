/**
 * Opens a cloud chat in the simulator app again and again, saves each open's
 * `[chat-timing]` lines and prints the table.
 *
 *   bun scripts/chat-open/measure.ts --out main --scenarios A,B,C --sizes short,p90,p99 --runs 5
 *
 * A: box asleep, app relaunched. B: box awake, app relaunched. C: box awake,
 * back to Home and the same chat again.
 *
 * --plan-cache cold  wait on Home until the API's 60 s cache of the plan ends;
 *                  warm (the default) reads the workspace list just before the press
 * --prime          open each chat once, not counted, before its runs
 * --killed-on-screen  restart the app without sending it to the background first
 * --app-data cleared  wipe the app's saved data before each relaunch, as after an install
 * --faults <json>  what the stand-in holds or refuses, as in its DEFAULTS
 * --row <y>        the row's height on screen, when Home shows other rows or a
 *                  project's header above it
 * --rig box        a real box instead of the stand-in: needs --row, and --asleep
 *                  and --awake, the shell commands that put the box in that state
 */
import { spawnSync } from "node:child_process";
import {
	closeSync,
	mkdirSync,
	openSync,
	readFileSync,
	readSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { CHAT_SIZES, isChatSize } from "./content";
import { printReport } from "./report";
import { chatOpenFrom, timingLines } from "./timing-log";
import { applyWorktreeEnv, ROOT } from "./worktree-env";

const { values: options } = parseArgs({
	options: {
		out: { type: "string", default: "run" },
		scenarios: { type: "string", default: "A,B,C" },
		sizes: { type: "string", default: "short" },
		runs: { type: "string", default: "5" },
		"plan-cache": { type: "string", default: "warm" },
		faults: { type: "string", default: "{}" },
		"app-data": { type: "string", default: "kept" },
		prime: { type: "boolean", default: false },
		"killed-on-screen": { type: "boolean", default: false },
		deadline: { type: "string", default: "30" },
		rig: { type: "string", default: "stand-in" },
		row: { type: "string" },
		asleep: { type: "string" },
		awake: { type: "string" },
	},
});

applyWorktreeEnv();
const MOBILE = join(ROOT, "apps/mobile");
const METRO_LOG = join(ROOT, ".tmp/eas-dev/metro.log");
const OUT = join(ROOT, "plans/local/chat-open/runs", options.out);
const APP = "sh.superset.mobile";
const APP_URL = `superset://expo-development-client/?url=${encodeURIComponent("http://localhost:8081")}&disableAutoLaunch=1&disableFab=1`;
const FIRST_ROW_Y = 184;
const ROW_HEIGHT = 40;
const HOME_READY = "markdown code ";
const HOME_BUTTON = 'label="Home" role="button"';
const BACK_AT = ["38", "84"];
const PRESS_WAIT_MS = 2_000;
/** Past the 2 s after which the app may save a chat to disk. */
const AFTER_OPEN_MS = 2_500;
/** An app that goes to the background saves its open chat; one killed on screen does not. */
const BACKGROUND_MS = 1_000;
const PLAN_CACHE_MS = 62_000;
const PLAN_MEMORY_MS = 11_000;
const PLAN_CHECK_MS = 1_000;

const session = Object.fromEntries(
	readFileSync(join(MOBILE, ".env.eas-simulator"), "utf8")
		.split("\n")
		.flatMap((line) => {
			const match = line.match(/^(?:export )?(\w+)=["']?(.*?)["']?$/);
			return match ? [[match[1], match[2]]] : [];
		}),
);

function device(...args: string[]) {
	const run = spawnSync("agent-device", args, {
		cwd: MOBILE,
		env: { ...process.env, ...session },
		encoding: "utf8",
		timeout: 60_000,
	});
	if (run.status !== 0)
		throw new Error(`agent-device ${args[0]}: ${run.stdout}${run.stderr}`);
}

const logSize = () => statSync(METRO_LOG).size;

function logSince(offset: number): string {
	const length = Math.max(0, logSize() - offset);
	const buffer = Buffer.alloc(length);
	const file = openSync(METRO_LOG, "r");
	readSync(file, buffer, 0, length, offset);
	closeSync(file);
	return buffer.toString("utf8");
}

async function until(
	ms: number,
	done: () => boolean | Promise<boolean>,
): Promise<boolean> {
	const deadline = Date.now() + ms;
	while (Date.now() < deadline) {
		if (await done()) return true;
		await sleep(100);
	}
	return done();
}

async function setBox(awake: boolean) {
	if (options.rig === "stand-in") {
		const port = process.env.RELAY_PORT;
		const response = await fetch(`http://localhost:${port}/__stand-in`, {
			method: "POST",
			body: JSON.stringify({ awake, ...JSON.parse(options.faults) }),
		});
		if (!response.ok) throw new Error("The stand-in did not answer");
		return;
	}
	const command = awake ? options.awake : options.asleep;
	if (!command) throw new Error("--rig box needs --asleep and --awake");
	const run = spawnSync("bash", ["-c", command], {
		cwd: ROOT,
		stdio: "inherit",
	});
	if (run.status !== 0) throw new Error(`failed: ${command}`);
}

async function relaunch() {
	if (!options["killed-on-screen"]) {
		device("home");
		await sleep(BACKGROUND_MS);
	}
	if (options["app-data"] === "cleared")
		device("settings", "clear-app-state", APP);
	const offset = logSize();
	device("open", APP, APP_URL, "--relaunch");
	const ready = await until(45_000, () =>
		timingLines(logSince(offset)).some((line) =>
			line.label.startsWith(HOME_READY),
		),
	);
	if (!ready) throw new Error("Home did not load");
	await sleep(1_500);
}

/** The accessibility tree leaves Home's rows out, so a press is by place and is proved by the log. */
async function openChat(y: number): Promise<string> {
	const offset = logSize();
	const opened = () => chatOpenFrom(logSince(offset));
	for (let attempt = 0; attempt < 8 && !opened(); attempt += 1) {
		device("press", "140", String(y));
		await until(PRESS_WAIT_MS, () => opened() !== null);
	}
	if (!opened()) throw new Error("The press opened no workspace");
	await until(
		Number(options.deadline) * 1_000,
		() => opened()?.canPrompt != null,
	);
	await sleep(AFTER_OPEN_MS);
	return logSince(offset);
}

const { apiUrl, signIn } = await import("../e2e/dev-session");
const account = await signIn();

/** A read from the plan cache does not renew it, so warm it until one read was a real check. */
async function setPlanCache() {
	if (options["plan-cache"] === "cold") return sleep(PLAN_CACHE_MS);
	const input = JSON.stringify({
		json: { organizationId: account.organizationId },
	});
	await until(PLAN_MEMORY_MS, async () => {
		const startedAt = Date.now();
		await fetch(
			`${apiUrl}/api/trpc/cloudWorkspace.list?input=${encodeURIComponent(input)}`,
			{ headers: { cookie: account.cookie } },
		);
		return Date.now() - startedAt > PLAN_CHECK_MS;
	});
}

async function goHome() {
	const inChat = () => {
		try {
			device("is", "visible", HOME_BUTTON);
			return true;
		} catch {
			return false;
		}
	};
	for (let attempt = 0; attempt < 4 && inChat(); attempt += 1) {
		device("press", ...BACK_AT);
		await sleep(1_000);
	}
	if (inChat()) throw new Error("The app did not go back to Home");
	await sleep(1_500);
}

const sizes = options.sizes.split(",").filter(isChatSize);
const scenarios = options.scenarios.split(",");
mkdirSync(OUT, { recursive: true });
for (const size of sizes) {
	const y = Number(
		options.row ?? FIRST_ROW_Y + CHAT_SIZES.indexOf(size) * ROW_HEIGHT,
	);
	for (const scenario of scenarios) {
		if (scenario === "C" || options.prime) {
			await relaunch();
			await setBox(true);
			await openChat(y);
		}
		for (let run = 1; run <= Number(options.runs); run += 1) {
			if (scenario === "C") {
				await goHome();
			} else {
				await relaunch();
				await setBox(scenario === "B");
			}
			await setPlanCache();
			const log = await openChat(y);
			const name = `${scenario}-${size}-${run}`;
			writeFileSync(
				join(OUT, `${name}.log`),
				log
					.split("\n")
					.filter((line) => line.includes("[chat-timing]"))
					.join("\n"),
			);
			const open = chatOpenFrom(log);
			console.log(
				`${name}: rows ${open?.firstRows} (${open?.firstRowsFrom}), box ${open?.boxAnswers}, prompt ${open?.canPrompt}`,
			);
			if (run === 1) device("screenshot", join(OUT, `${name}.png`));
		}
	}
}
printReport(OUT);
