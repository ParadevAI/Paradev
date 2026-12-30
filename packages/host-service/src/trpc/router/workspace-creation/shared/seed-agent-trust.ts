/**
 * Pre-trusts a host-created folder in the launching agent CLIs' trust
 * stores, so their first interactive launch skips the "do you trust this
 * folder?" dialog. Session folders need this because they are standalone
 * repos: agent CLIs treat a git repo root as its own trust domain (worktrees
 * inherit from the main checkout, plain dirs from trusted ancestors, but a
 * fresh standalone repo inherits nothing), so every new session would
 * otherwise prompt. Auto-trusting is sound only because the host itself just
 * created the folder as an empty scaffold — never seed a folder with
 * pre-existing user content.
 *
 * Each store is the CLI's own sanctioned escape hatch: Claude's untrusted-
 * folder error says to set `projects[<path>].hasTrustDialogAccepted: true`
 * in its state file, Codex persists `trust_level = "trusted"` in
 * config.toml the same way, Antigravity lists trusted folders under
 * `trustedWorkspaces` in its settings.json, and Gemini maps folders to a
 * trust level in trustedFolders.json. Everything here is best-effort — a failed seed
 * just means the dialog shows once.
 */

import { existsSync, realpathSync } from "node:fs";
import {
	chmod,
	mkdtemp,
	readFile,
	rename,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { resolveWriteTarget } from "@superset/agent-setup";
import { parse } from "shell-quote";
import type { HostDb } from "../../../../db";
import { getLocalProject } from "../../../../projects/local-project-store";
import { resolveDefaultAccountEnv } from "../../usage/default-account";

type TrustFamily = "claude" | "codex" | "agy" | "gemini";

type LaunchCommand = { command: string; args?: readonly string[] };

type AgentLaunchConfig = LaunchCommand & {
	presetId: string;
	env: Record<string, string>;
};

interface TrustTarget {
	family: TrustFamily;
	file: string;
}

const ENV_ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s;

function programName(token: string): string {
	return (token.split(/[\\/]/).pop() ?? "").toLowerCase().replace(/\.exe$/, "");
}

function commandTokens(config: LaunchCommand): string[] {
	const command = config.command.trim();
	const args = config.args ?? [];
	if (!/\s/.test(command)) return [command, ...args];
	const [first = ""] = command.split(/\s+/);
	// shell-quote reads backslashes as escapes, which breaks Windows paths.
	if (programName(first) !== "env" && !ENV_ASSIGNMENT.test(first)) {
		return [first];
	}
	const tokens: string[] = [];
	for (const token of parse(command, (key) => process.env[key] ?? "")) {
		if (typeof token === "string") tokens.push(token);
		else if ("op" in token && token.op === "glob") tokens.push(token.pattern);
		else break;
	}
	return [...tokens, ...args];
}

function unwrapEnvCommand(config: LaunchCommand): {
	executable: string;
	env: Record<string, string>;
	clearsInherited: boolean;
	unset: string[];
} {
	const tokens = commandTokens(config);
	let index = 0;
	let clearsInherited = false;
	const unset: string[] = [];
	if (programName(tokens[0] ?? "") === "env") {
		for (index = 1; index < tokens.length; index++) {
			const token = tokens[index] ?? "";
			const short = /^-(i*)(?:u(.*))?$/s.exec(token);
			if (token === "--ignore-environment") {
				clearsInherited = true;
			} else if (token === "--unset" && tokens[index + 1]) {
				unset.push(tokens[++index] ?? "");
			} else if (token.startsWith("--unset=")) {
				unset.push(token.slice("--unset=".length));
			} else if (short) {
				if (short[1] || short[2] === undefined) clearsInherited = true;
				if (short[2] !== undefined) {
					const name = short[2] || tokens[++index];
					if (!name) break;
					unset.push(name);
				}
			} else {
				if (token === "--") index++;
				break;
			}
		}
	}
	const env: Record<string, string> = {};
	for (; index < tokens.length; index++) {
		const match = ENV_ASSIGNMENT.exec(tokens[index] ?? "");
		if (!match?.[1]) break;
		env[match[1]] = match[2] ?? "";
	}
	const program = tokens[index] ?? "";
	return {
		executable: programName(program),
		env,
		clearsInherited,
		unset,
	};
}

/**
 * Provider family of an agent config, from its preset id or launch
 * executable. The executable check covers custom presets that still run the
 * stock `claude`/`codex` binaries (possibly via absolute paths, `env`
 * wrappers, or wrappers named after them).
 */
export function resolveTrustFamily(
	config: LaunchCommand & { presetId: string },
): TrustFamily | null {
	const { executable } = unwrapEnvCommand(config);
	for (const family of ["claude", "codex", "agy", "gemini"] as const) {
		if (config.presetId === family || executable === family) return family;
	}
	return null;
}

/**
 * Trust-store file for one agent config, mirroring launch-time resolution:
 * per-agent env wins over the host-default account selection
 * (`{...accountEnv, ...config.env}` in buildTerminalAgentLaunch, and the
 * agent wrapper's pointer-file fallback reads the same DB-backed selection),
 * and an `env VAR=value` wrapper in the command wins over both.
 * Claude keeps state inside a custom CLAUDE_CONFIG_DIR but next door at
 * `~/.claude.json` for the default home; Codex always uses
 * `$CODEX_HOME/config.toml`.
 */
export function resolveTrustTarget(
	db: HostDb,
	config: AgentLaunchConfig,
): TrustTarget | null {
	const family = resolveTrustFamily(config);
	if (family === null) return null;
	if (family === "agy") {
		return {
			family,
			file: join(homedir(), ".gemini", "antigravity-cli", "settings.json"),
		};
	}
	const wrapper = unwrapEnvCommand(config);
	const inherited: Record<string, string> = wrapper.clearsInherited
		? {}
		: {
				...(family === "gemini" ? {} : resolveDefaultAccountEnv(db, family)),
				...config.env,
			};
	for (const name of wrapper.unset) delete inherited[name];
	const env = { ...inherited, ...wrapper.env };
	const home = env.HOME || homedir();
	if (family === "gemini") {
		return {
			family,
			file:
				env.GEMINI_CLI_TRUSTED_FOLDERS_PATH ||
				join(env.GEMINI_CLI_HOME || home, ".gemini", "trustedFolders.json"),
		};
	}
	if (family === "claude") {
		const configDir = env.CLAUDE_CONFIG_DIR;
		return {
			family,
			file: configDir
				? join(configDir, ".claude.json")
				: join(home, ".claude.json"),
		};
	}
	const codexHome = env.CODEX_HOME || join(home, ".codex");
	return { family, file: join(codexHome, "config.toml") };
}

/**
 * Same-directory tmp write + rename, so a crash never truncates the store.
 * The replacement keeps the store's existing mode — these files can sit next
 * to credentials, so a user-tightened mode must survive the rewrite — and a
 * brand-new store starts owner-only. `~/.codex/config.toml` is one of the
 * files people most often symlink into a dotfiles repo, and rename would
 * replace the link, so the write follows it to the same target agent-setup's
 * writeFileIfChanged resolves.
 */
async function atomicWrite(file: string, content: string): Promise<void> {
	const target = resolveWriteTarget(file);
	const mode = await stat(target).then(
		(info) => info.mode & 0o777,
		() => 0o600,
	);
	const tmpDir = await mkdtemp(join(dirname(target), ".superset-trust-"));
	const tmpFile = join(tmpDir, "next");
	try {
		await writeFile(tmpFile, content);
		await chmod(tmpFile, mode);
		await rename(tmpFile, target);
	} finally {
		await rm(tmpDir, { recursive: true, force: true });
	}
}

/**
 * Merge `projects[<path>].hasTrustDialogAccepted: true` into a Claude state
 * file, preserving every other key. A corrupt file throws instead of being
 * clobbered. No-op when the entry is already trusted.
 */
export async function seedClaudeFolderTrust(
	stateFile: string,
	folderPath: string,
): Promise<void> {
	let state: Record<string, unknown> = {};
	if (existsSync(stateFile)) {
		state = JSON.parse(await readFile(stateFile, "utf-8"));
	} else if (!existsSync(dirname(stateFile))) {
		// A missing config dir means this login was never set up — the CLI's
		// own onboarding (which includes trust) will run anyway.
		return;
	}
	const projects = (state.projects ?? {}) as Record<
		string,
		Record<string, unknown> | undefined
	>;
	// `false` is Claude's default scaffold value ("dialog never accepted"),
	// not a recorded decline — the CLI persists no decline state (declining
	// just exits). So overwriting false → true is the intended seed, unlike
	// Codex's explicit "untrusted", which is preserved below.
	const existing = projects[folderPath];
	if (existing?.hasTrustDialogAccepted === true) return;
	state.projects = {
		...projects,
		[folderPath]: { ...existing, hasTrustDialogAccepted: true },
	};
	await atomicWrite(stateFile, JSON.stringify(state, null, 2));
}

/**
 * True when the config already defines a `projects` entry for `folderPath`,
 * tolerating header spacing and both TOML string styles (plus top-level
 * dotted keys). Appending a duplicate table would make the whole file
 * unparseable for Codex, so detection must be broader than the exact header
 * Codex itself writes.
 */
function codexProjectEntryExists(content: string, folderPath: string): boolean {
	const entry =
		/^\s*\[?\s*projects\s*\.\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')\s*[\].]/;
	for (const line of content.split(/\r?\n/)) {
		const match = entry.exec(line);
		if (!match) continue;
		const key =
			match[1] !== undefined ? match[1].replace(/\\(["\\])/g, "$1") : match[2];
		if (key === folderPath) return true;
	}
	return false;
}

/**
 * Append a `[projects."<path>"]` table with `trust_level = "trusted"` to a
 * Codex config.toml. An existing entry for the path is left untouched — a
 * user's explicit "untrusted" must not be overridden.
 */
export async function seedCodexFolderTrust(
	configFile: string,
	folderPath: string,
): Promise<void> {
	let content = "";
	if (existsSync(configFile)) {
		content = await readFile(configFile, "utf-8");
		if (codexProjectEntryExists(content, folderPath)) return;
	} else if (!existsSync(dirname(configFile))) {
		return;
	}
	const escaped = folderPath.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
	const block = `[projects."${escaped}"]\ntrust_level = "trusted"\n`;
	const next =
		content.length === 0 ? block : `${content.replace(/\n*$/, "\n\n")}${block}`;
	await atomicWrite(configFile, next);
}

/**
 * Append `folderPath` to `trustedWorkspaces` in Antigravity's settings.json,
 * preserving every other key. A corrupt file throws instead of being
 * clobbered. No-op when the folder is already listed.
 */
export async function seedAgyFolderTrust(
	settingsFile: string,
	folderPath: string,
): Promise<void> {
	let settings: Record<string, unknown> = {};
	if (existsSync(settingsFile)) {
		settings = JSON.parse(await readFile(settingsFile, "utf-8"));
	} else if (!existsSync(dirname(settingsFile))) {
		return;
	}
	const trusted = Array.isArray(settings.trustedWorkspaces)
		? settings.trustedWorkspaces
		: [];
	if (trusted.includes(folderPath)) return;
	settings.trustedWorkspaces = [...trusted, folderPath];
	await atomicWrite(settingsFile, JSON.stringify(settings, null, 2));
}

/**
 * Antigravity does not carry a main checkout's trust over to its worktrees,
 * as Claude and Codex do. Trust the worktree when the user already trusted
 * the main checkout.
 */
export async function inheritAgyWorktreeTrust(
	settingsFile: string,
	mainRepoPath: string,
	worktreePath: string,
): Promise<void> {
	if (!existsSync(settingsFile)) return;
	const settings = JSON.parse(await readFile(settingsFile, "utf-8"));
	const trusted: unknown[] = Array.isArray(settings.trustedWorkspaces)
		? settings.trustedWorkspaces
		: [];
	const mainRepo = normalizeFolderPath(mainRepoPath);
	const mainRepoTrusted = trusted.some(
		(entry) =>
			typeof entry === "string" && normalizeFolderPath(entry) === mainRepo,
	);
	if (!mainRepoTrusted) return;
	await seedAgyFolderTrust(settingsFile, normalizeFolderPath(worktreePath));
}

type GeminiTrustRules = Record<string, unknown>;

async function readGeminiTrustRules(file: string): Promise<GeminiTrustRules> {
	return existsSync(file) ? JSON.parse(await readFile(file, "utf-8")) : {};
}

// Gemini saves lowercased paths on macOS and Windows.
function geminiPathKey(path: string): string {
	const normalized = normalizeFolderPath(path);
	return process.platform === "darwin" || process.platform === "win32"
		? normalized.toLowerCase()
		: normalized;
}

function containsPath(parent: string, child: string): boolean {
	const path = relative(parent, child);
	return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

/** Gemini's own lookup: the longest rule that covers the folder wins. */
function resolveGeminiFolderTrust(
	rules: GeminiTrustRules,
	folderPath: string,
): boolean | undefined {
	const folder = geminiPathKey(folderPath);
	let longest = -1;
	let trusted: boolean | undefined;
	for (const [rulePath, level] of Object.entries(rules)) {
		const root = geminiPathKey(
			level === "TRUST_PARENT" ? dirname(rulePath) : rulePath,
		);
		if (rulePath.length <= longest || !containsPath(root, folder)) continue;
		longest = rulePath.length;
		trusted = level === "TRUST_FOLDER" || level === "TRUST_PARENT";
	}
	return trusted;
}

/**
 * Add a `TRUST_FOLDER` rule to Gemini's trustedFolders.json. A folder that a
 * rule already covers is left untouched, so an explicit "do not trust" stays.
 */
export async function seedGeminiFolderTrust(
	trustFile: string,
	folderPath: string,
): Promise<void> {
	if (!existsSync(dirname(trustFile))) return;
	const rules = await readGeminiTrustRules(trustFile);
	if (resolveGeminiFolderTrust(rules, folderPath) !== undefined) return;
	await atomicWrite(
		trustFile,
		JSON.stringify(
			{ ...rules, [geminiPathKey(folderPath)]: "TRUST_FOLDER" },
			null,
			2,
		),
	);
}

/** Trust the worktree when the user already trusted the main checkout. */
export async function inheritGeminiWorktreeTrust(
	trustFile: string,
	mainRepoPath: string,
	worktreePath: string,
): Promise<void> {
	const rules = await readGeminiTrustRules(trustFile);
	if (resolveGeminiFolderTrust(rules, mainRepoPath) !== true) return;
	await seedGeminiFolderTrust(trustFile, worktreePath);
}

function normalizeFolderPath(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		return resolve(path);
	}
}

/**
 * Seed trust for `folderPath` in the launching agent's trust store, if it
 * has a known one. `config` is the already-resolved host agent config of the
 * agent about to launch. Best-effort: failures log and the dialog shows
 * once.
 */
export async function seedAgentFolderTrust(
	db: HostDb,
	folderPath: string,
	config: AgentLaunchConfig,
): Promise<void> {
	try {
		const target = resolveTrustTarget(db, config);
		if (target === null) return;
		const normalized = normalizeFolderPath(folderPath);
		// A relative config dir is relative to the agent's cwd, the session folder.
		const file = resolve(folderPath, target.file);
		if (target.family === "claude") {
			await seedClaudeFolderTrust(file, normalized);
		} else if (target.family === "agy") {
			await seedAgyFolderTrust(file, normalized);
		} else if (target.family === "gemini") {
			await seedGeminiFolderTrust(file, normalized);
		} else {
			await seedCodexFolderTrust(file, normalized);
		}
	} catch (err) {
		console.warn(
			`[agents.run] failed to pre-trust session folder '${folderPath}' for agent '${config.presetId}':`,
			err,
		);
	}
}

/**
 * Trust a workspace folder for the agent about to launch in it. A session
 * folder is seeded outright; a worktree only gets the trust its main checkout
 * already has.
 */
export async function seedWorkspaceAgentTrust(
	db: HostDb,
	workspace: { projectId: string | null; worktreePath: string },
	config: AgentLaunchConfig,
): Promise<void> {
	if (workspace.projectId === null) {
		await seedAgentFolderTrust(db, workspace.worktreePath, config);
		return;
	}
	try {
		const target = resolveTrustTarget(db, config);
		if (target?.family !== "agy" && target?.family !== "gemini") return;
		const project = getLocalProject(db, workspace.projectId);
		if (!project) return;
		const inheritTrust =
			target.family === "gemini"
				? inheritGeminiWorktreeTrust
				: inheritAgyWorktreeTrust;
		await inheritTrust(
			resolve(workspace.worktreePath, target.file),
			project.repoPath,
			workspace.worktreePath,
		);
	} catch (err) {
		console.warn(
			`[agents.run] failed to carry folder trust to worktree '${workspace.worktreePath}' for agent '${config.presetId}':`,
			err,
		);
	}
}
