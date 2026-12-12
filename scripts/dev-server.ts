#!/usr/bin/env bun
/**
 * Cross-platform launcher for the app `dev` scripts.
 *
 * The old scripts wrapped the command in a POSIX shell to expand
 * `${VAR:-default}`, which needs `sh`, so Windows could not start them. This
 * resolves the port, the root .env, and the env overrides here, then runs the
 * command with Bun Shell, which finds node_modules/.bin on every platform.
 *
 * Usage: bun ../../scripts/dev-server.ts [flags] -- <command...>
 *
 * Flags:
 *   --cwd <dir>         working directory for the command (default: process.cwd())
 *   --env-file <path>   env file to read (default: <repo>/.env)
 *   --port-default <n>  port when the env var is unset or invalid; omit for no-port mode
 *   --port-var <NAME>   env var that overrides the port
 *   --default-env K=V   set K to V (tokens expanded) only when K is unset or empty
 *   --env-map K=V       set K to V (tokens expanded)
 *
 * In <command...>, @port@ is the resolved port and @NAME@ is the value of NAME,
 * substituted here so the shell never has to expand anything.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { $ } from "bun";

export type EnvSource = Record<string, string | undefined>;

const ENV_LINE = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;
const TOKEN = /@([A-Za-z_][A-Za-z0-9_]*)@/g;

/** `KEY=value` lines, with `export `, comments, and quotes handled. */
export function parseEnvFile(text: string): Record<string, string> {
	const env: Record<string, string> = {};
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		const match = line.match(ENV_LINE);
		if (match) env[match[1] as string] = envValue(match[2] as string);
	}
	return env;
}

function envValue(raw: string): string {
	const value = raw.trim();
	const quoted = /^(['"])(.*)\1$/.exec(value);
	if (!quoted) return value.replace(/\s+#.*$/, "");
	const body = quoted[2] as string;
	return quoted[1] === '"' ? body.replace(/\\n/g, "\n") : body;
}

/** Env value if it is a usable TCP port, else the fallback. */
export function resolvePort(raw: string | undefined, fallback: string): string {
	const port = Number(raw);
	const valid = /^\d+$/.test(raw ?? "") && port >= 1 && port <= 65535;
	return valid ? String(port) : fallback;
}

/** Replace @port@ and @NAME@ tokens; unset names become empty, as in `sh`. */
export function expandTokens(
	input: string,
	env: EnvSource,
	port?: string,
): string {
	return input.replace(TOKEN, (_match, name: string) =>
		name === "port" ? (port ?? "") : (env[name] ?? ""),
	);
}

export interface EnvOptions {
	fileEnv?: Record<string, string>;
	baseEnv?: EnvSource;
	/** Applied in order, only where the name is unset or empty. */
	defaults?: Record<string, string>;
	/** Applied in order, always. */
	overrides?: Record<string, string>;
	port?: string;
}

/** The .env file, then the real process env, then defaults, then overrides. */
export function buildEnv(options: EnvOptions = {}): Record<string, string> {
	const env: Record<string, string> = { ...options.fileEnv };
	for (const [name, value] of Object.entries(options.baseEnv ?? {})) {
		if (value !== undefined) env[name] = value;
	}
	for (const [name, value] of Object.entries(options.defaults ?? {})) {
		if (!env[name]) env[name] = expandTokens(value, env, options.port);
	}
	for (const [name, value] of Object.entries(options.overrides ?? {})) {
		env[name] = expandTokens(value, env, options.port);
	}
	return env;
}

export interface PlanOptions extends EnvOptions {
	command: string[];
	cwd?: string;
	portDefault?: string;
	portVar?: string;
}

export interface Plan {
	argv: string[];
	env: Record<string, string>;
}

/** Env map plus the argv with every token already substituted. */
export function buildPlan(options: PlanOptions): Plan {
	const baseEnv = options.baseEnv ?? {};
	const port =
		options.portDefault === undefined
			? undefined
			: resolvePort(
					options.portVar
						? (baseEnv[options.portVar] ?? options.fileEnv?.[options.portVar])
						: undefined,
					options.portDefault,
				);
	const env = buildEnv({
		fileEnv: options.fileEnv,
		baseEnv,
		defaults: options.defaults,
		overrides: options.overrides,
		port,
	});
	const argv = options.command.map((token) => expandTokens(token, env, port));
	return { argv, env };
}

export interface ParsedArgs extends PlanOptions {
	envFile?: string;
	defaults: Record<string, string>;
	overrides: Record<string, string>;
}

export function parseArgs(argv: string[]): ParsedArgs {
	const split = argv.indexOf("--");
	const flags = split === -1 ? argv : argv.slice(0, split);
	const parsed: ParsedArgs = {
		command: split === -1 ? [] : argv.slice(split + 1),
		cwd: process.cwd(),
		defaults: {},
		overrides: {},
	};
	for (let i = 0; i < flags.length; i += 2) {
		const name = flags[i];
		const value = flags[i + 1];
		if (value === undefined) {
			throw new Error(`dev-server: ${name} needs a value`);
		}
		switch (name) {
			case "--cwd":
				parsed.cwd = value;
				break;
			case "--env-file":
				parsed.envFile = value;
				break;
			case "--port-default":
				parsed.portDefault = value;
				break;
			case "--port-var":
				parsed.portVar = value;
				break;
			case "--default-env":
				assign(parsed.defaults as Record<string, string>, value);
				break;
			case "--env-map":
				assign(parsed.overrides as Record<string, string>, value);
				break;
			default:
				throw new Error(`dev-server: unknown flag ${name}`);
		}
	}
	return parsed;
}

function assign(target: Record<string, string>, pair: string): void {
	const at = pair.indexOf("=");
	if (at < 1) throw new Error(`dev-server: expected KEY=VALUE, got '${pair}'`);
	target[pair.slice(0, at)] = pair.slice(at + 1);
}

async function main(): Promise<never> {
	const parsed = parseArgs(process.argv.slice(2));
	if (parsed.command.length === 0) {
		throw new Error("dev-server: missing command after '--'");
	}

	const envFile = parsed.envFile ?? resolve(import.meta.dir, "..", ".env");
	const fileEnv = existsSync(envFile)
		? parseEnvFile(readFileSync(envFile, "utf8"))
		: {};
	const { argv, env } = buildPlan({ ...parsed, fileEnv, baseEnv: process.env });

	for (const signal of ["SIGINT", "SIGTERM"] as const) {
		process.on(signal, () => {
			// Bun Shell owns the child and the terminal signals it too, so give it time
			// to exit; never wait forever for one that ignores the signal.
			setTimeout(() => process.exit(signal === "SIGINT" ? 130 : 143), 5000);
		});
	}

	const { exitCode } = await $`${argv}`.cwd(parsed.cwd).env(env).nothrow();
	process.exit(exitCode);
}

if (import.meta.main) await main();
