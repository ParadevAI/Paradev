import { describe, expect, test } from "bun:test";
// biome-ignore lint/style/noRestrictedImports: test file needs fs/path for source verification
import { readdirSync, readFileSync } from "node:fs";
// biome-ignore lint/style/noRestrictedImports: test file needs fs/path for source verification
import { join, relative } from "node:path";

const ROUTES_DIR = import.meta.dir;
const ROUTE_FILE = /^(page|layout|__root)\.tsx$/;

function routeFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return routeFiles(path);
		return ROUTE_FILE.test(entry.name) ? [path] : [];
	});
}

/** The TanStack plugin cannot split an exported component, so it and its imports go into the startup bundle. */
function exportedRouteComponents(source: string): string[] {
	const names = [...source.matchAll(/\bcomponent:\s*([A-Za-z_$][\w$]*)/g)].map(
		(match) => match[1],
	);
	return names.filter((name) =>
		[
			`export\\s+(default\\s+)?(async\\s+)?(function\\*?|const|let|var|class)\\s+${name}\\b`,
			`export\\s+default\\s+${name}\\b`,
			`export\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`,
		].some((pattern) => new RegExp(pattern).test(source)),
	);
}

describe("route components", () => {
	test.each([
		["export function Page() {}", true],
		["export default function Page() {}", true],
		["export async function Page() {}", true],
		["export default async function Page() {}", true],
		["export const Page = () => null;", true],
		["function Page() {}\nexport default Page;", true],
		["function Page() {}\nexport { Page as default };", true],
		["function Page() {}\nexport { Page };", true],
		["function Page() {}\nexport const PageHeader = 1;", false],
		["function Page() {}", false],
	])("finds an exported component in %p: %p", (exports, found) => {
		const source = `export const Route = createFileRoute("/x")({ component: Page });\n${exports}`;
		expect(exportedRouteComponents(source)).toEqual(found ? ["Page"] : []);
	});

	test("are not exported, so each route component loads with its route", () => {
		const exported = routeFiles(ROUTES_DIR).flatMap((file) =>
			exportedRouteComponents(readFileSync(file, "utf8")).map(
				(name) => `${relative(ROUTES_DIR, file)}: ${name}`,
			),
		);
		expect(exported).toEqual([]);
	});
});
