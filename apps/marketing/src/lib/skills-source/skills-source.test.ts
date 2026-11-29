import { describe, expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { SUPERSET_MANAGED_SKILLS } from "@superset/shared/plugins";
import { unzipSync } from "fflate";
import matter from "gray-matter";
import {
	BUNDLED_SKILLS_DIR,
	fetchSkill,
	PUBLIC_ONLY_SKILLS_DIR,
	SKILL_NAMES,
	skillArchive,
	skillArchiveResponse,
	skillFiles,
	skillResponse,
	withFrontmatterName,
} from "./skills-source";

const ORIGIN = "https://paradev.com";

const get = (skill: string, file = "SKILL.md") =>
	skillResponse(
		new Request(`${ORIGIN}/.well-known/agent-skills/${skill}/${file}`),
		skill,
		file,
	);

async function folderFiles(dir: string): Promise<string[]> {
	const entries = await readdir(dir, { recursive: true, withFileTypes: true });
	return entries
		.filter((entry) => entry.isFile())
		.map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
		.sort();
}

describe("agent skills source", () => {
	test("publishes every bundled skill as paradev-<name>, plus each public-only folder", async () => {
		const publicOnly = (
			await readdir(PUBLIC_ONLY_SKILLS_DIR, { withFileTypes: true })
		)
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name)
			.sort();
		expect(publicOnly).toContain("paradev-mcp");
		expect(SKILL_NAMES).toEqual([
			...SUPERSET_MANAGED_SKILLS.map((skill) => `paradev-${skill.name}`),
			...publicOnly,
		]);
	});

	test("lists every file in the skill folder", async () => {
		const files = await skillFiles("paradev-10x");
		expect(files?.paths).toEqual(
			await folderFiles(path.join(BUNDLED_SKILLS_DIR, "10x")),
		);
		expect(files?.paths).toContain("scripts/audit.sh");
	});

	test("serves each bundled skill under its published name", async () => {
		for (const { name } of SUPERSET_MANAGED_SKILLS) {
			const response = await get(`paradev-${name}`);
			expect(response.status).toBe(200);
			expect(matter(await response.text()).data.name).toBe(`paradev-${name}`);
		}
	});

	test("changes only the name line of the served SKILL.md", async () => {
		const source = await readFile(
			path.join(BUNDLED_SKILLS_DIR, "page", "SKILL.md"),
			"utf-8",
		);
		const served = await fetchSkill("paradev-page");
		expect(served).toBe(source.replace(/^name: page$/m, "name: paradev-page"));
	});

	test("serves the other files byte for byte", async () => {
		const response = await get("paradev-browser", "references/browser-use.md");
		expect(response.status).toBe(200);
		expect(await response.text()).toBe(
			await readFile(
				path.join(BUNDLED_SKILLS_DIR, "browser", "references/browser-use.md"),
				"utf-8",
			),
		);
	});

	test("serves the public-only skill from its folder, unchanged", async () => {
		const response = await get("paradev-mcp");
		expect(response.status).toBe(200);
		expect(await response.text()).toBe(
			await readFile(
				path.join(PUBLIC_ONLY_SKILLS_DIR, "paradev-mcp", "SKILL.md"),
				"utf-8",
			),
		);
	});

	test("bare and superset- names redirect permanently to paradev-<name>, keeping the file", async () => {
		for (const skill of ["orchestrate", "superset-orchestrate"]) {
			const response = await get(skill);
			expect(response.status).toBe(308);
			expect(response.headers.get("location")).toBe(
				`${ORIGIN}/.well-known/agent-skills/paradev-orchestrate/SKILL.md`,
			);
		}
		expect(
			(await get("standup", "scripts/sweep.sh")).headers.get("location"),
		).toBe(
			`${ORIGIN}/.well-known/agent-skills/paradev-standup/scripts/sweep.sh`,
		);
	});

	test("superset-<name> of a public-only skill redirects too, but its bare name does not", async () => {
		const response = await get("superset-mcp");
		expect(response.status).toBe(308);
		expect(response.headers.get("location")).toBe(
			`${ORIGIN}/.well-known/agent-skills/paradev-mcp/SKILL.md`,
		);
		expect((await get("mcp")).status).toBe(404);
	});

	test("an unknown skill or file is not found", async () => {
		for (const skill of ["ghost", "superset-ghost", "paradev-ghost"]) {
			expect((await get(skill)).status).toBe(404);
		}
		expect((await get("paradev-page", "missing.md")).status).toBe(404);
		expect((await get("paradev-page", "../10x/SKILL.md")).status).toBe(404);
	});
});

describe("skill archives", () => {
	test("hold every file, with SKILL.md as served", async () => {
		const archive = await skillArchive("paradev-standup");
		const files = unzipSync(archive?.bytes ?? new Uint8Array());
		expect(Object.keys(files).sort()).toEqual(archive?.paths ?? []);
		expect(new TextDecoder().decode(files["SKILL.md"])).toBe(
			(await fetchSkill("paradev-standup")) ?? "",
		);
		expect(Object.keys(files)).toContain("scripts/sweep.sh");
	});

	test("are the same bytes every time, so the digest holds", async () => {
		const first = await skillArchive("paradev-10x");
		const second = await skillArchive("paradev-10x");
		expect(second?.digest).toBe(first?.digest ?? "");
		const served = await skillArchiveResponse("paradev-10x.zip");
		const bytes = new Uint8Array(await served.arrayBuffer());
		const digest = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
		expect(`sha256:${digest}`).toBe(first?.digest ?? "");
	});

	test("only exist for published names with the .zip suffix", async () => {
		expect((await skillArchiveResponse("paradev-10x")).status).toBe(404);
		expect((await skillArchiveResponse("superset-10x.zip")).status).toBe(404);
	});
});

describe("withFrontmatterName", () => {
	test("rewrites only the name line inside the frontmatter", () => {
		const file =
			"---\nname: page\ndescription: x\n---\n\nname: body line stays\n";
		expect(withFrontmatterName(file, "paradev-page")).toBe(
			"---\nname: paradev-page\ndescription: x\n---\n\nname: body line stays\n",
		);
	});

	test("leaves a file without frontmatter alone", () => {
		expect(withFrontmatterName("name: x\n", "y")).toBe("name: x\n");
	});
});
