import fs from "node:fs";
import { copyFile, mkdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { RENAMED_PLUGIN_ENTRIES } from "@superset/shared/slash-commands";
import { writeFileIfChanged } from "./agent-wrappers-common";
import { getBundledPluginDir } from "./config";
import { readInstalledPluginSources } from "./installed-plugins";

export const MANAGED_SKILL_MARKER = "<!-- superset-managed-skill v1 -->";

/**
 * Marks the `paradev-<skill>` dirs under ~/.agents/skills. Builds from before
 * that name know only MANAGED_SKILL_MARKER, so they leave these dirs alone
 * instead of reaping them as stale.
 */
export const PARADEV_MANAGED_SKILL_MARKER = "<!-- paradev-managed-skill v1 -->";

/**
 * Sentinel file marking a directory as Superset-managed (used for the Claude
 * plugin dir, whose manifest is JSON and can't carry the markdown marker).
 */
export const MANAGED_SENTINEL_NAME = ".superset-managed";

/** Namespace subdirectories for managed commands under ~/.agents/commands. */
export const MANAGED_COMMAND_NAMESPACE = "paradev";

/** Reaped, never written. */
export const LEGACY_MANAGED_COMMAND_NAMESPACE = "superset";

/**
 * Claude Code loads any ~/.claude/skills/<name> directory containing a
 * .claude-plugin/plugin.json as a "skills-directory plugin" named
 * `<name>@skills-dir`, namespacing its skills as `<name>:<skill>`. Marketplace
 * plugin skills are grafted into it rather than each claiming a directory of
 * their own, so Claude sees one Paradev plugin however many are installed.
 */
const BUNDLED_SOURCE_NAME = "paradev";

/** Still honoured in disabled-skill ids and refused as a plugin name. */
const LEGACY_BUNDLED_SOURCE_NAME = "superset";

export const CLAUDE_PLUGIN_NAME = "paradev";

/**
 * Skills exposed as slash commands to the in-app chat. Deliberately a curated
 * allowlist (the chat menu shouldn't mirror every skill); everything else in
 * the bundled plugin is provisioned automatically.
 */
const COMMAND_SKILLS = ["feedback", "10x", "setup", "doctor"] as const;

export interface PluginSkillSource {
	name: string;
	dir: string;
}

interface ResolvedSource {
	source: PluginSkillSource;
	skills: string[] | null;
}

interface ExtraTree {
	destRelative: string;
	src: string;
	transform?: (relativePath: string, contents: string) => string;
}

export interface ManagedSkillsOptions {
	homeDir?: string;
	templatesDir?: string;
	disabledSkills?: readonly string[];
	pluginSources?: readonly PluginSkillSource[];
	/** Overrides the ledger path; defaults to the one every provisioner reads. */
	installedPluginsFile?: string;
}

/**
 * Inserts the managed marker right after the frontmatter block so both the
 * writer and the reaper can tell managed files apart from user-authored ones.
 */
export function withManagedMarker(
	content: string,
	marker: string = MANAGED_SKILL_MARKER,
): string {
	if (content.includes(marker)) return content;
	const frontmatterEnd = content.startsWith("---\n")
		? content.indexOf("\n---\n", 4)
		: -1;
	if (frontmatterEnd === -1) return `${marker}\n${content}`;
	const insertAt = frontmatterEnd + "\n---\n".length;
	return `${content.slice(0, insertAt)}${marker}\n${content.slice(insertAt)}`;
}

/** Rewrites the frontmatter `name:` so it matches the destination directory. */
export function setFrontmatterName(content: string, name: string): string {
	if (!content.startsWith("---\n")) return content;
	const frontmatterEnd = content.indexOf("\n---\n", 4);
	if (frontmatterEnd === -1) return content;
	const frontmatter = content.slice(0, frontmatterEnd);
	const rewritten = frontmatter.replace(/^name:[^\n]*$/m, `name: ${name}`);
	return rewritten + content.slice(frontmatterEnd);
}

function isSkillDisabled(
	disabled: ReadonlySet<string>,
	sourceName: string,
	skillName: string,
): boolean {
	if (disabled.has(`${sourceName}/${skillName}`)) return true;
	if (sourceName !== BUNDLED_SOURCE_NAME) return false;
	return (
		disabled.has(skillName) ||
		disabled.has(`${LEGACY_BUNDLED_SOURCE_NAME}/${skillName}`)
	);
}

function resolvePluginSources(
	pluginSources: readonly PluginSkillSource[] = [],
): ResolvedSource[] {
	const seen = new Set([BUNDLED_SOURCE_NAME, LEGACY_BUNDLED_SOURCE_NAME]);
	const resolved: ResolvedSource[] = [];
	for (const source of pluginSources) {
		if (seen.has(source.name)) {
			console.warn(
				`[agent-setup] Ignoring plugin source "${source.name}": that name is already provisioned`,
			);
			continue;
		}
		seen.add(source.name);
		const skills = listSourceSkills(source.dir);
		if (skills === null) {
			console.warn(
				`[agent-setup] Source for "${source.name}" is unreadable; keeping what it already provisioned`,
			);
		}
		resolved.push({ source, skills });
	}
	return resolved;
}

function isUserOwnedFile(filePath: string): boolean {
	if (!fs.existsSync(filePath)) return false;
	const contents = fs.readFileSync(filePath, "utf-8");
	return (
		!contents.includes(MANAGED_SKILL_MARKER) &&
		!contents.includes(PARADEV_MANAGED_SKILL_MARKER)
	);
}

function isManagedDir(dirPath: string): boolean {
	if (fs.existsSync(path.join(dirPath, MANAGED_SENTINEL_NAME))) return true;
	const skillMd = path.join(dirPath, "SKILL.md");
	return fs.existsSync(skillMd) && !isUserOwnedFile(skillMd);
}

function listFilesRecursive(root: string, relative = ""): string[] {
	const files: string[] = [];
	const absolute = relative ? path.join(root, relative) : root;
	for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
		const entryRelative = relative
			? path.join(relative, entry.name)
			: entry.name;
		if (entry.isDirectory()) {
			files.push(...listFilesRecursive(root, entryRelative));
		} else if (entry.isFile()) {
			files.push(entryRelative);
		}
	}
	return files;
}

/**
 * Mirrors src into dest file-by-file (writeFileIfChanged semantics), removing
 * previously-managed files that no longer exist in src. Files for which
 * `isExcluded` returns true are treated as absent from src — skipped on the
 * way in, and reaped on the way out if a prior sync already wrote them.
 * `extraTrees` grafts directories that live outside src into subpaths of dest;
 * they count as part of src, so the reaper keeps rather than orphans them.
 * `isPreserved` marks paths that are neither written nor reaped — for content
 * whose source is temporarily unreadable and must survive the run.
 * `relocate` maps a path in src to its path in dest.
 */
async function syncDir(
	src: string,
	dest: string,
	isExcluded?: (relativePath: string) => boolean,
	extraTrees: readonly ExtraTree[] = [],
	isPreserved?: (relativePath: string) => boolean,
	transform?: (relativePath: string, contents: string) => string,
	relocate: (relativePath: string) => string = (relativePath) => relativePath,
): Promise<void> {
	const copies: {
		source: string;
		relative: string;
		destRelative: string;
		contents?: string;
	}[] = listFilesRecursive(src)
		.filter((file) => !isExcluded?.(file))
		.map((file) => ({
			source: path.join(src, file),
			relative: file,
			destRelative: relocate(file),
		}));

	for (const tree of extraTrees) {
		for (const file of listFilesRecursive(tree.src)) {
			const source = path.join(tree.src, file);
			const relative = path.join(tree.destRelative, file);
			copies.push({
				source,
				relative,
				destRelative: relative,
				contents: tree.transform?.(file, fs.readFileSync(source, "utf-8")),
			});
		}
	}

	for (const { source, relative, destRelative, contents } of copies) {
		const target = path.join(dest, destRelative);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		// Skills may bundle scripts/; keep them runnable after provisioning.
		const executable = (fs.statSync(source).mode & 0o111) !== 0;
		const raw = contents ?? fs.readFileSync(source, "utf-8");
		writeFileIfChanged(
			target,
			transform ? transform(relative, raw) : raw,
			executable ? 0o755 : 0o644,
		);
	}
	const wanted = new Set(copies.map((c) => path.join(dest, c.destRelative)));
	if (fs.existsSync(dest)) {
		for (const file of listFilesRecursive(dest)) {
			const absolute = path.join(dest, file);
			if (file === MANAGED_SENTINEL_NAME || wanted.has(absolute)) continue;
			if (isPreserved?.(file)) continue;
			await rm(absolute);
			let parent = path.dirname(absolute);
			while (
				parent !== dest &&
				fs.existsSync(parent) &&
				fs.readdirSync(parent).length === 0
			) {
				await rm(parent, { recursive: true });
				parent = path.dirname(parent);
			}
		}
	}
}

/**
 * Marketplace plugin skills as directories to graft under the Paradev plugin
 * dir's own `skills/`. Claude namespaces by plugin directory, so these answer
 * to `paradev:<plugin>-<skill>`; the prefix is what keeps two plugins
 * shipping the same skill name apart, and it matches the directory names used
 * under ~/.agents/skills so a skill is called the same thing everywhere.
 */
function claudeSkillTrees(
	sources: readonly ResolvedSource[],
	disabledSkills: ReadonlySet<string>,
): ExtraTree[] {
	const trees: ExtraTree[] = [];
	for (const { source, skills } of sources) {
		for (const skillName of skills ?? []) {
			if (isSkillDisabled(disabledSkills, source.name, skillName)) continue;
			const dirName = `${source.name}-${skillName}`;
			trees.push({
				destRelative: path.join("skills", dirName),
				src: path.join(source.dir, "skills", skillName),
				transform: (relativePath, contents) =>
					relativePath === "SKILL.md"
						? setFrontmatterName(contents, dirName)
						: contents,
			});
		}
	}
	return trees;
}

function setManifestName(contents: string, name: string): string {
	try {
		const manifest = JSON.parse(contents) as Record<string, unknown>;
		return `${JSON.stringify({ ...manifest, name }, null, "\t")}\n`;
	} catch {
		return contents;
	}
}

function isManifest(relativePath: string): boolean {
	return (
		relativePath === "plugin.json" ||
		relativePath === path.join(".claude-plugin", "plugin.json")
	);
}

/** Gives a renamed command its new file name. */
function relocateRenamedCommand(relativePath: string): string {
	const [dir, ...rest] = relativePath.split(path.sep);
	if (dir !== "commands" || rest.length !== 1) return relativePath;
	const renamed = RENAMED_PLUGIN_ENTRIES[rest[0]?.replace(/\.md$/, "") ?? ""];
	return renamed ? path.join("commands", `${renamed}.md`) : relativePath;
}

function nameManifest(relativePath: string, contents: string): string {
	return isManifest(relativePath)
		? setManifestName(contents, CLAUDE_PLUGIN_NAME)
		: contents;
}

/**
 * Provisions the bundled plugin, plus every installed plugin's skills, as the
 * `paradev` Claude Code skills-directory plugin inside one Claude config dir —
 * `~/.claude` for the default account, or a profile dir whose own `skills/`
 * the user owns (a shared profile links `skills/` at the default account
 * instead, and gets it that way). Writes nothing when the directory exists
 * without our sentinel: the user owns it.
 */
async function provisionClaudePlugin(
	bundledPluginDir: string,
	claudeDir: string,
	disabledSkills: ReadonlySet<string>,
	pluginSources: readonly ResolvedSource[],
): Promise<void> {
	const skillsRoot = path.join(claudeDir, "skills");
	const target = path.join(skillsRoot, CLAUDE_PLUGIN_NAME);
	const sentinel = path.join(target, MANAGED_SENTINEL_NAME);
	if (fs.existsSync(target) && !fs.existsSync(sentinel)) {
		console.log(`[agent-setup] Skipping user-owned plugin dir at ${target}`);
	} else {
		const unreadable = pluginSources
			.filter((entry) => entry.skills === null)
			.map((entry) => ({
				name: entry.source.name,
				prefix: `skills${path.sep}${entry.source.name}-`,
			}));
		await syncDir(
			bundledPluginDir,
			target,
			(relativePath) => {
				const [dir, skillName] = relativePath.split(path.sep);
				return (
					dir === "skills" &&
					isSkillDisabled(disabledSkills, BUNDLED_SOURCE_NAME, skillName ?? "")
				);
			},
			claudeSkillTrees(pluginSources, disabledSkills),
			(relativePath) =>
				unreadable.some(
					(entry) =>
						relativePath.startsWith(entry.prefix) &&
						!isSkillDisabled(
							disabledSkills,
							entry.name,
							relativePath.slice(entry.prefix.length).split(path.sep)[0] ?? "",
						),
				),
			nameManifest,
			relocateRenamedCommand,
		);
		writeFileIfChanged(sentinel, `${MANAGED_SKILL_MARKER}\n`, 0o644);
	}
}

function agentsSkillMarker(sourceName: string): string {
	return sourceName === BUNDLED_SOURCE_NAME
		? PARADEV_MANAGED_SKILL_MARKER
		: MANAGED_SKILL_MARKER;
}

function readPluginSkill(
	sourceDir: string,
	pluginSkill: string,
): string | null {
	const sourcePath = path.join(sourceDir, "skills", pluginSkill, "SKILL.md");
	if (!fs.existsSync(sourcePath)) return null;
	return fs.readFileSync(sourcePath, "utf-8");
}

/**
 * Every skill in a source ships everywhere automatically unless the user
 * disabled it — adding a skill to plugins/paradev/skills/ requires no code
 * change here. Returns null on enumeration failure, which the caller must
 * treat as "keep whatever this source already provisioned": an empty desired
 * set would hand every one of its directories to the reaper.
 */
function listSourceSkills(sourceDir: string): string[] | null {
	if (!fs.existsSync(sourceDir)) return null;
	const skillsDir = path.join(sourceDir, "skills");
	if (!fs.existsSync(skillsDir)) return [];
	try {
		return fs
			.readdirSync(skillsDir, { withFileTypes: true })
			.filter(
				(entry) =>
					entry.isDirectory() &&
					fs.existsSync(path.join(skillsDir, entry.name, "SKILL.md")),
			)
			.map((entry) => entry.name);
	} catch (error) {
		console.warn(`[agent-setup] Failed to enumerate ${skillsDir}:`, error);
		return null;
	}
}

/**
 * Copies a bundled skill's extra files (anything besides SKILL.md) verbatim.
 * File by file rather than `fs.cp`: in a packaged app the source sits inside
 * app.asar, whose fs shim has no `opendir`, and `cp` walks directories with it.
 */
async function copyBundledExtras(
	sourceDir: string,
	targetDir: string,
): Promise<void> {
	for (const file of listFilesRecursive(sourceDir)) {
		if (file === "SKILL.md") continue;
		const target = path.join(targetDir, file);
		await mkdir(path.dirname(target), { recursive: true });
		await copyFile(path.join(sourceDir, file), target);
	}
}

function isSameDir(a: string, b: string): boolean {
	try {
		return fs.realpathSync(a) === fs.realpathSync(b);
	} catch {
		return false;
	}
}

function provisionedDirsFor(root: string, sourceName: string): string[] {
	if (!fs.existsSync(root)) return [];
	try {
		return fs
			.readdirSync(root, { withFileTypes: true })
			.filter(
				(entry) =>
					entry.isDirectory() && entry.name.startsWith(`${sourceName}-`),
			)
			.map((entry) => entry.name);
	} catch {
		return [];
	}
}

async function reapStaleSkillDirs(
	root: string,
	desiredNames: Set<string>,
): Promise<void> {
	if (!fs.existsSync(root)) return;
	for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
		if (!entry.isDirectory() || desiredNames.has(entry.name)) continue;
		const dirPath = path.join(root, entry.name);
		if (!isManagedDir(dirPath)) continue;
		await rm(dirPath, { recursive: true });
		console.log(`[agent-setup] Reaped stale managed skill ${entry.name}`);
	}
}

async function reapStaleCommands(
	namespaceDir: string,
	desiredFiles: Set<string>,
): Promise<void> {
	if (!fs.existsSync(namespaceDir)) return;
	for (const entry of fs.readdirSync(namespaceDir, { withFileTypes: true })) {
		if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
		if (desiredFiles.has(entry.name)) continue;
		const filePath = path.join(namespaceDir, entry.name);
		if (isUserOwnedFile(filePath)) continue;
		await rm(filePath);
		console.log(`[agent-setup] Reaped stale managed command ${entry.name}`);
	}
}

let provisioning: Promise<void> = Promise.resolve();

/**
 * Runs one provisioning after another. Each reads installed_plugins.json when
 * it starts and reaps what is absent, so an overlapping older run could delete
 * the skills a newer one just wrote; boot starts one without waiting for it.
 */
export function createManagedSkills(
	options: ManagedSkillsOptions = {},
): Promise<void> {
	const next = provisioning.then(() => provisionManagedSkills(options));
	provisioning = next.catch(() => undefined);
	return next;
}

async function provisionManagedSkills(
	options: ManagedSkillsOptions,
): Promise<void> {
	const homeDir = options.homeDir ?? os.homedir();
	const bundledPluginDir = options.templatesDir
		? path.join(options.templatesDir, "plugin")
		: getBundledPluginDir();
	const disabledSkills = new Set(options.disabledSkills ?? []);

	if (!fs.existsSync(path.join(bundledPluginDir, "skills"))) {
		console.warn(
			`[agent-setup] Bundled plugin missing at ${bundledPluginDir}; skipping managed skills`,
		);
		return;
	}

	const claudeDir = path.join(homeDir, ".claude");
	const claudeSkillsRoot = path.join(claudeDir, "skills");
	const agentsSkillsRoot = path.join(homeDir, ".agents", "skills");
	const sharedSkillsRoot = isSameDir(claudeSkillsRoot, agentsSkillsRoot);
	const commandsRoot = path.join(homeDir, ".agents", "commands");
	const commandsDir = path.join(commandsRoot, MANAGED_COMMAND_NAMESPACE);
	const legacyCommandsDir = path.join(
		commandsRoot,
		LEGACY_MANAGED_COMMAND_NAMESPACE,
	);

	const installed =
		options.pluginSources ??
		readInstalledPluginSources(options.installedPluginsFile);
	if (installed === null) {
		console.warn(
			"[agent-setup] Skipping skill provisioning and reaping — installed_plugins.json is unreadable",
		);
		return;
	}
	const pluginSources = resolvePluginSources(installed);

	try {
		await provisionClaudePlugin(
			bundledPluginDir,
			claudeDir,
			disabledSkills,
			pluginSources,
		);
		// skills/ holds only the plugin dir; anything else marker-bearing there is stale.
		if (!sharedSkillsRoot) {
			await reapStaleSkillDirs(claudeSkillsRoot, new Set([CLAUDE_PLUGIN_NAME]));
		}
	} catch (error) {
		console.warn("[agent-setup] Failed to provision Claude plugin:", error);
	}

	const bundledSkills = listSourceSkills(bundledPluginDir);
	if (bundledSkills === null) {
		console.warn(
			"[agent-setup] Skipping skill provisioning and reaping — bundled plugin unreadable",
		);
		return;
	}

	const desiredAgentsDirs = new Set<string>();
	const sources: ResolvedSource[] = [
		{
			source: { name: BUNDLED_SOURCE_NAME, dir: bundledPluginDir },
			skills: bundledSkills,
		},
		...pluginSources,
	];

	for (const { source, skills } of sources) {
		if (skills === null) {
			for (const existing of provisionedDirsFor(
				agentsSkillsRoot,
				source.name,
			)) {
				const skillName = existing.slice(source.name.length + 1);
				if (isSkillDisabled(disabledSkills, source.name, skillName)) continue;
				desiredAgentsDirs.add(existing);
			}
			continue;
		}

		for (const pluginSkill of skills) {
			if (isSkillDisabled(disabledSkills, source.name, pluginSkill)) continue;
			const dirName = `${source.name}-${pluginSkill}`;
			try {
				const raw = readPluginSkill(source.dir, pluginSkill);
				if (raw === null) continue;
				desiredAgentsDirs.add(dirName);
				const targetDir = path.join(agentsSkillsRoot, dirName);
				const skillMdPath = path.join(targetDir, "SKILL.md");
				if (isUserOwnedFile(skillMdPath)) {
					console.log(
						`[agent-setup] Skipping user-owned skill at ${skillMdPath}`,
					);
					continue;
				}
				fs.mkdirSync(targetDir, { recursive: true });
				writeFileIfChanged(
					skillMdPath,
					withManagedMarker(
						setFrontmatterName(raw, dirName),
						agentsSkillMarker(source.name),
					),
					0o644,
				);
				await copyBundledExtras(
					path.join(source.dir, "skills", pluginSkill),
					targetDir,
				);
			} catch (error) {
				desiredAgentsDirs.add(dirName);
				console.warn(
					`[agent-setup] Failed to provision skill ${dirName}:`,
					error,
				);
			}
		}
	}

	const desiredCommandFiles = new Set<string>();
	for (const pluginSkill of COMMAND_SKILLS) {
		if (isSkillDisabled(disabledSkills, BUNDLED_SOURCE_NAME, pluginSkill)) {
			continue;
		}
		const fileName = `${pluginSkill}.md`;
		try {
			const raw = readPluginSkill(bundledPluginDir, pluginSkill);
			if (raw === null) continue;
			desiredCommandFiles.add(fileName);
			const filePath = path.join(commandsDir, fileName);
			if (isUserOwnedFile(filePath)) {
				console.log(`[agent-setup] Skipping user-owned command at ${filePath}`);
				continue;
			}
			fs.mkdirSync(commandsDir, { recursive: true });
			writeFileIfChanged(filePath, withManagedMarker(raw), 0o644);
		} catch (error) {
			desiredCommandFiles.add(fileName);
			console.warn(
				`[agent-setup] Failed to provision command ${fileName}:`,
				error,
			);
		}
	}

	try {
		await reapStaleSkillDirs(
			agentsSkillsRoot,
			sharedSkillsRoot
				? new Set([...desiredAgentsDirs, CLAUDE_PLUGIN_NAME])
				: desiredAgentsDirs,
		);
		await reapStaleCommands(commandsDir, desiredCommandFiles);
		await reapStaleCommands(legacyCommandsDir, new Set());
	} catch (error) {
		console.warn("[agent-setup] Failed to reap stale managed skills:", error);
	}

	console.log("[agent-setup] Managed skills provisioned");
}

/**
 * Provisions the bundled Superset plugin into one Claude config dir. Used for
 * a secondary account whose `skills/` directory the user owns, so it can't be
 * linked at the default account's — the plugin is written into it directly
 * instead of being shared.
 */
export async function provisionManagedClaudePluginAt(
	claudeDir: string,
	options: ManagedSkillsOptions = {},
): Promise<void> {
	const bundledPluginDir = options.templatesDir
		? path.join(options.templatesDir, "plugin")
		: getBundledPluginDir();
	if (!fs.existsSync(path.join(bundledPluginDir, "skills"))) {
		console.warn(
			`[agent-setup] Bundled plugin missing at ${bundledPluginDir}; skipping plugin provisioning for ${claudeDir}`,
		);
		return;
	}
	const installed =
		options.pluginSources ??
		readInstalledPluginSources(options.installedPluginsFile);
	if (installed === null) {
		console.warn(
			`[agent-setup] Skipping plugin provisioning for ${claudeDir} — installed_plugins.json is unreadable`,
		);
		return;
	}
	await provisionClaudePlugin(
		bundledPluginDir,
		claudeDir,
		new Set(options.disabledSkills ?? []),
		resolvePluginSources(installed),
	);
	await reapStaleSkillDirs(
		path.join(claudeDir, "skills"),
		new Set([CLAUDE_PLUGIN_NAME]),
	);
}
