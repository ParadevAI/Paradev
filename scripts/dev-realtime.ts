#!/usr/bin/env bun
/**
 * `bun run dev:realtime`. Replaces `apps/realtime/scripts/dev-local.sh`: it
 * needs the root .env and has to restart wrangler after a client abort, which
 * every app relaunch causes. No POSIX shell involved.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnvFile } from "./dev-server.ts";

const ROOT = resolve(import.meta.dir, "..");
const REALTIME_DIR = resolve(ROOT, "apps/realtime");

const envFile = resolve(ROOT, ".env");
if (!existsSync(envFile)) {
	console.error("dev:realtime: no .env; run setup first");
	process.exit(1);
}

const fileEnv = parseEnvFile(readFileSync(envFile, "utf8"));
// Sourcing .env in the old script kept the process environment too, so a var
// exported in the shell satisfies the requirement just as a .env line does.
const merged: Record<string, string | undefined> = {
	...process.env,
	...fileEnv,
};
const required = [
	"REALTIME_PORT",
	"NEXT_PUBLIC_API_URL",
	"REALTIME_NUDGE_SECRET",
];
for (const name of required) {
	if (!merged[name]) {
		console.error(`dev:realtime: ${name} is not set in .env`);
		process.exit(1);
	}
}

const env: Record<string, string | undefined> = {
	...merged,
	CI: "1",
	WRANGLER_SEND_METRICS: "false",
};

const args = [
	"wrangler",
	"dev",
	"--local",
	"--port",
	merged.REALTIME_PORT as string,
	"--var",
	`NEXT_PUBLIC_API_URL:${merged.NEXT_PUBLIC_API_URL}`,
	"--var",
	`NUDGE_SECRET:${merged.REALTIME_NUDGE_SECRET}`,
	"--var",
	`AGENT_SESSION_SECRET:${merged.AGENT_SESSION_SECRET ?? ""}`,
	"--var",
	`USERCONTENT_URL:${merged.USERCONTENT_URL ?? "https://frame.supersetusercontent.com"}`,
];

for (const signal of ["SIGINT", "SIGTERM"] as const) {
	process.on(signal, () => process.exit(0));
}

// wrangler exits when a client aborts; restart it instead of surfacing that.
while (true) {
	const { exitCode } = await Bun.$`${args}`
		.cwd(REALTIME_DIR)
		.env(env)
		.nothrow();
	console.log(`dev:realtime: wrangler exited (${exitCode}), restarting`);
	await Bun.sleep(1000);
}
