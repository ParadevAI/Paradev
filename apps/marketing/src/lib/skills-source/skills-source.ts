import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { SUPERSET_MANAGED_SKILLS } from "@superset/shared/plugins";
import { zipSync } from "fflate";

const PUBLISHED_PREFIX = "paradev-";
const LEGACY_PREFIX = "superset-";
const SKILL_FILE = "SKILL.md";
const ARCHIVE_SUFFIX = ".zip";
const ARCHIVE_MTIME = new Date("2000-01-01T00:00:00Z");

export const BUNDLED_SKILLS_DIR = path.join(
	process.cwd(),
	"../../plugins/paradev/skills",
);
export const PUBLIC_ONLY_SKILLS_DIR = path.join(
	process.cwd(),
	"../../scripts/skills-repo/skills",
);

const BUNDLED_NAMES: readonly string[] = SUPERSET_MANAGED_SKILLS.map(
	(skill) => skill.name,
);

const PUBLIC_ONLY_NAMES: readonly string[] = readdirSync(
	PUBLIC_ONLY_SKILLS_DIR,
	{
		withFileTypes: true,
	},
)
	.filter((entry) => entry.isDirectory())
	.map((entry) => entry.name)
	.sort();

const publishedName = (bundled: string) => `${PUBLISHED_PREFIX}${bundled}`;

export const SKILL_NAMES: readonly string[] = [
	...BUNDLED_NAMES.map(publishedName),
	...PUBLIC_ONLY_NAMES,
];

export function skillUrl(name: string, file = SKILL_FILE): string {
	return `/.well-known/agent-skills/${name}/${file}`;
}

export function skillArchiveUrl(name: string): string {
	return `/.well-known/agent-skills/${name}${ARCHIVE_SUFFIX}`;
}

export function isSkillName(value: string): boolean {
	return SKILL_NAMES.includes(value);
}

/** The published name an old `superset-<name>` or bare bundled URL now lives under, if any. */
export function legacySkillTarget(value: string): string | null {
	if (value.startsWith(LEGACY_PREFIX)) {
		const target = publishedName(value.slice(LEGACY_PREFIX.length));
		return SKILL_NAMES.includes(target) ? target : null;
	}
	return BUNDLED_NAMES.includes(value) ? publishedName(value) : null;
}

/** Sets the frontmatter `name:` line, leaving every other byte as it was. */
export function withFrontmatterName(content: string, name: string): string {
	const match = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(content);
	if (!match) return content;
	const frontmatter = match[0].replace(/^name:.*$/m, `name: ${name}`);
	return frontmatter + content.slice(match[0].length);
}

function bundledFolder(name: string): string | null {
	const bundled = name.startsWith(PUBLISHED_PREFIX)
		? name.slice(PUBLISHED_PREFIX.length)
		: null;
	return bundled !== null && BUNDLED_NAMES.includes(bundled) ? bundled : null;
}

export interface SkillFiles {
	/** Paths relative to the skill folder, `/`-separated and sorted. */
	paths: string[];
	read(file: string): Promise<Uint8Array<ArrayBuffer> | null>;
}

/** Every file in a published skill's folder, with SKILL.md under its published name. */
export async function skillFiles(name: string): Promise<SkillFiles | null> {
	const bundled = bundledFolder(name);
	const dir = PUBLIC_ONLY_NAMES.includes(name)
		? path.join(PUBLIC_ONLY_SKILLS_DIR, name)
		: bundled
			? path.join(BUNDLED_SKILLS_DIR, bundled)
			: null;
	if (!dir) return null;
	const entries = await readdir(dir, {
		recursive: true,
		withFileTypes: true,
	}).catch(() => null);
	if (!entries) return null;
	const paths = entries
		.filter((entry) => entry.isFile())
		.map((entry) =>
			path
				.relative(dir, path.join(entry.parentPath, entry.name))
				.split(path.sep)
				.join("/"),
		)
		.sort();
	if (!paths.includes(SKILL_FILE)) return null;
	return {
		paths,
		async read(file) {
			if (!paths.includes(file)) return null;
			const bytes = await readFile(path.join(dir, file));
			if (file !== SKILL_FILE) return new Uint8Array(bytes);
			return new TextEncoder().encode(
				withFrontmatterName(bytes.toString("utf-8"), name),
			);
		},
	};
}

export async function fetchSkill(name: string): Promise<string | null> {
	const content = await (await skillFiles(name))?.read(SKILL_FILE);
	return content ? new TextDecoder().decode(content) : null;
}

export interface SkillArchive {
	bytes: Uint8Array<ArrayBuffer>;
	digest: string;
	paths: string[];
}

/** A zip of the skill folder that is the same bytes on every build and request. */
export async function skillArchive(name: string): Promise<SkillArchive | null> {
	const files = await skillFiles(name);
	if (!files) return null;
	const entries: Record<string, Uint8Array> = {};
	for (const file of files.paths) {
		const content = await files.read(file);
		if (content) entries[file] = content;
	}
	const bytes = new Uint8Array(
		zipSync(entries, { level: 9, mtime: ARCHIVE_MTIME }),
	);
	const digest = createHash("sha256").update(bytes).digest("hex");
	return { bytes, digest: `sha256:${digest}`, paths: files.paths };
}

function contentType(file: string): string {
	return file.endsWith(".md")
		? "text/markdown; charset=utf-8"
		: "text/plain; charset=utf-8";
}

const CACHE_CONTROL = "public, max-age=3600, s-maxage=3600";

export async function skillResponse(
	request: Request,
	skill: string,
	file: string,
): Promise<Response> {
	const target = legacySkillTarget(skill);
	if (target) {
		return Response.redirect(new URL(skillUrl(target, file), request.url), 308);
	}
	if (!isSkillName(skill)) {
		return new Response("Not found", { status: 404 });
	}
	const content = await (await skillFiles(skill))?.read(file);
	if (!content) {
		return new Response("Not found", { status: 404 });
	}
	return new Response(content, {
		headers: {
			"content-type": contentType(file),
			"Cache-Control": CACHE_CONTROL,
		},
	});
}

export async function skillArchiveResponse(segment: string): Promise<Response> {
	const name = segment.endsWith(ARCHIVE_SUFFIX)
		? segment.slice(0, -ARCHIVE_SUFFIX.length)
		: null;
	const archive = name && isSkillName(name) ? await skillArchive(name) : null;
	if (!archive) {
		return new Response("Not found", { status: 404 });
	}
	return new Response(archive.bytes, {
		headers: {
			"content-type": "application/zip",
			"Cache-Control": CACHE_CONTROL,
		},
	});
}
