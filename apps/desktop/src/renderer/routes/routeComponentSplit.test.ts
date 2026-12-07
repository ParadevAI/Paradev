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
		new RegExp(
			`export\\s+(function|const|let|class)\\s+${name}\\b|export\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`,
		).test(source),
	);
}

describe("route components", () => {
	test("are not exported, so each route component loads with its route", () => {
		const exported = routeFiles(ROUTES_DIR).flatMap((file) =>
			exportedRouteComponents(readFileSync(file, "utf8")).map(
				(name) => `${relative(ROUTES_DIR, file)}: ${name}`,
			),
		);
		expect(exported).toEqual([]);
	});
});
