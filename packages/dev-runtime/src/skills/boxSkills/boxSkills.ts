import { randomUUID } from "node:crypto";
import { pluginTreeHash } from "@superset/shared/plugins/bundle";
import { HostCallError, type HostClient } from "@superset_sh/harness/embed";
import { BOX_ENV } from "../../definition/definition.ts";
import type { SkillEntry } from "../skillIndex/skillIndex.ts";
import type { SkillStore, SkillTree } from "../skillStore/skillStore.ts";
import { tarArchive } from "./utils/tarArchive/index.ts";

export interface BoxSkillPaths {
	/** The box user's home; skills are linked at `<home>/.agents/skills/<name>`. */
	home: string;
	/** The Drive; cached bundles go in `<drive>/.cache/skills`, the Dev's own skills are in `<drive>/skills`. */
	drive: string;
}

export const BOX_SKILL_PATHS: BoxSkillPaths = {
	home: BOX_ENV.HOME,
	drive: "/agent",
};

/** The file in each cached skill folder that names its `<name>@<version>`, written last. */
export const SKILL_MARKER = ".skill";

/** A rename that fails when the folder is there already, which `mv` would move into. */
const RENAME = `node -e 'require("fs").renameSync(process.argv[1], process.argv[2])'`;

const SAFE_SEGMENT = /^(?!\.{1,2}$)[A-Za-z0-9._+-]{1,200}$/;

type Placement =
	| {
			name: string;
			kind: "cached";
			key: string;
			tree: () => Promise<SkillTree>;
	  }
	| { name: string; kind: "dev"; folder: string };

export interface BoxSkillsResult {
	unpacked: string[];
	linked: string[];
	skipped: string[];
}

/** The longest one read of a process waits. */
const READ_WAIT_MS = 20_000;

const isMissing = (error: unknown) =>
	error instanceof HostCallError && error.code === "NOT_FOUND";

const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

function textTree(text: string): SkillTree {
	return {
		files: new Map([["SKILL.md", new TextEncoder().encode(text)]]),
		executable: new Set(),
	};
}

async function placementOf(
	store: SkillStore,
	entry: SkillEntry,
): Promise<Placement | null> {
	if (entry.source === "platform") {
		const skill = store.platformSkills().find((s) => s.name === entry.name);
		if (!skill) return null;
		const tree = textTree(skill.text);
		const version = pluginTreeHash(tree).slice(0, 12);
		return {
			name: entry.name,
			kind: "cached",
			key: `${entry.name}@${version}`,
			tree: async () => tree,
		};
	}
	if (entry.source === "dev") {
		const skill = store.devSkills().find((s) => s.name === entry.name);
		if (!skill || !SAFE_SEGMENT.test(skill.folder)) return null;
		return { name: entry.name, kind: "dev", folder: skill.folder };
	}
	const { plugin, marketplace, version } = entry;
	if (!plugin || !marketplace || !version || !SAFE_SEGMENT.test(version))
		return null;
	const skill = (
		await store.pluginSkills({ plugin, marketplace, version })
	).skills.find((s) => s.name === entry.name);
	if (!skill) return null;
	return {
		name: entry.name,
		kind: "cached",
		key: `${entry.name}@${version}`,
		tree: () =>
			store.pluginSkillTree({
				plugin,
				marketplace,
				version,
				folder: skill.folder,
			}),
	};
}

async function readText(
	client: HostClient,
	path: string,
): Promise<string | null> {
	try {
		const { base64 } = await client.readFile({ path });
		return Buffer.from(base64, "base64").toString("utf8");
	} catch (error) {
		if (isMissing(error)) return null;
		throw error;
	}
}

async function listNames(client: HostClient, path: string): Promise<string[]> {
	try {
		return (await client.readdir({ path })).map((entry) => entry.name);
	} catch (error) {
		if (isMissing(error)) return [];
		throw error;
	}
}

async function sameFile(client: HostClient, a: string, b: string) {
	const [left, right] = await Promise.all([
		client.stat({ path: a }),
		client.stat({ path: b }),
	]);
	return (
		left.exists &&
		right.exists &&
		left.size === right.size &&
		left.mtimeMs === right.mtimeMs
	);
}

async function runScript(
	client: HostClient,
	sessionId: string,
	command: string,
): Promise<void> {
	const { jobId } = await client.exec({
		sessionId,
		callId: `box-skills-${randomUUID()}`,
		description: "Put the turn's skills in ~/.agents/skills",
		command,
	});
	let offset = 0;
	let output = "";
	for (;;) {
		const read = await client.output({
			sessionId,
			jobId,
			fromOffset: offset,
			waitMs: READ_WAIT_MS,
		});
		offset = read.nextOffset;
		output += read.chunk;
		if (read.status === "running") continue;
		if (read.status === "done" && read.exitCode === 0) return;
		throw new Error(
			`Putting the skills in the box failed (${read.status}, exit ${read.exitCode}): ${output.slice(-2_000)}`,
		);
	}
}

/**
 * Puts each of the turn's skills at `~/.agents/skills/<name>` in the box, as a link. Platform and plugin skills are
 * unpacked once into the Drive's cache, with their modes; the Dev's own skills are linked where they are. A box that
 * already has the turn's skills gets reads only.
 */
export async function syncBoxSkills(input: {
	client: HostClient;
	skills: SkillEntry[];
	store: SkillStore;
	sessionId: string;
	paths?: BoxSkillPaths;
}): Promise<BoxSkillsResult> {
	const { client } = input;
	const paths = input.paths ?? BOX_SKILL_PATHS;
	const linksDir = `${paths.home}/.agents/skills`;
	const cacheDir = `${paths.drive}/.cache/skills`;
	const linkOf = (name: string) => `${linksDir}/${name}`;
	const targetOf = (placement: Placement) =>
		placement.kind === "cached"
			? `${cacheDir}/${placement.key}`
			: `${paths.drive}/skills/${placement.folder}`;

	const skipped: string[] = [];
	const placements: Placement[] = [];
	for (const entry of input.skills) {
		const placement = SAFE_SEGMENT.test(entry.name)
			? await placementOf(input.store, entry)
			: null;
		if (placement) placements.push(placement);
		else skipped.push(entry.name);
	}

	const [present, states] = await Promise.all([
		listNames(client, linksDir),
		Promise.all(
			placements.map(async (placement) => {
				if (placement.kind === "dev") {
					const linked = await sameFile(
						client,
						`${linkOf(placement.name)}/SKILL.md`,
						`${targetOf(placement)}/SKILL.md`,
					);
					return { placement, linked, cached: true };
				}
				const marker = (path: string) =>
					readText(client, `${path}/${SKILL_MARKER}`);
				if ((await marker(linkOf(placement.name))) === placement.key)
					return { placement, linked: true, cached: true };
				const cached = (await marker(targetOf(placement))) === placement.key;
				return { placement, linked: false, cached };
			}),
		),
	]);

	const wanted = new Set(placements.map((placement) => placement.name));
	const stale = present.filter((name) => !wanted.has(name));
	const toUnpack = states.filter((state) => !state.cached);
	const toLink = states.filter((state) => !state.linked);
	if (toUnpack.length === 0 && toLink.length === 0 && stale.length === 0)
		return { unpacked: [], linked: [], skipped };

	const lines = ["set -e"];
	const run = randomUUID();
	if (toUnpack.length > 0)
		lines.push(
			`find ${quote(cacheDir)} -mindepth 1 -maxdepth 1 -name '*.unpacking*' -mmin +60 -exec rm -rf {} +`,
		);
	for (const { placement } of toUnpack) {
		if (placement.kind !== "cached") continue;
		const tree = await placement.tree();
		const files = new Map(tree.files);
		files.set(SKILL_MARKER, new TextEncoder().encode(placement.key));
		const archive = `${targetOf(placement)}.unpacking-${run}.tar`;
		await client.writeFile({
			path: archive,
			base64: tarArchive({ files, executable: tree.executable }).toString(
				"base64",
			),
			createParents: true,
		});
		const target = quote(targetOf(placement));
		const inPlace = `[ "$(cat ${quote(`${targetOf(placement)}/${SKILL_MARKER}`)} 2>/dev/null)" = ${quote(placement.key)} ]`;
		const staging = quote(`${targetOf(placement)}.unpacking-${run}`);
		// Another turn or helper may put the same skill there meanwhile: its folder is as good.
		lines.push(
			`mkdir -p ${staging}`,
			`tar -xmf ${quote(archive)} -C ${staging}`,
			`rm -f ${quote(archive)}`,
			`${RENAME} ${staging} ${target} 2>/dev/null || ${inPlace} || { rm -rf ${target}; ${RENAME} ${staging} ${target}; }`,
			`rm -rf ${staging}`,
		);
	}
	lines.push(`mkdir -p ${quote(linksDir)}`);
	for (const { placement } of toLink) {
		const link = quote(linkOf(placement.name));
		const target = quote(targetOf(placement));
		lines.push(
			`ln -sfn ${target} ${link} 2>/dev/null || [ "$(readlink ${link})" = ${target} ]`,
		);
	}
	for (const name of stale) {
		const link = quote(linkOf(name));
		lines.push(`if [ -L ${link} ]; then rm -f ${link}; fi`);
	}
	await runScript(client, input.sessionId, lines.join("\n"));

	return {
		unpacked: toUnpack.map(({ placement }) => placement.name),
		linked: toLink.map(({ placement }) => placement.name),
		skipped,
	};
}
