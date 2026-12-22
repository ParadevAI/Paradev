import { expect, test } from "bun:test";
import {
	formatReport,
	type SourceText,
	scanAnimationCost,
} from "./animation-guard";

const REPO_ROOT = Bun.fileURLToPath(
	new URL("../../../../../../", import.meta.url),
);
const GUARDED_DIRS = [
	"apps/desktop/src/renderer",
	"packages/ui/src",
	"packages/panes/src",
	"packages/chat-ui/src",
	"apps/web/src",
];
const GUARD_DIR = "apps/desktop/src/renderer/lib/animation-guard/";

async function read(pattern: string): Promise<SourceText[]> {
	const paths = [...new Bun.Glob(pattern).scanSync({ cwd: REPO_ROOT })].filter(
		(path) => !path.includes("node_modules/") && !path.startsWith(GUARD_DIR),
	);
	return Promise.all(
		paths.map(async (path) => ({
			path,
			text: await Bun.file(`${REPO_ROOT}${path}`).text(),
		})),
	);
}

const isShipped = (path: string) => !/\.(test|spec|stories)\.tsx?$/.test(path);

test("animations in the renderer and shared UI stay cheap", async () => {
	const targets = (
		await Promise.all(
			GUARDED_DIRS.map((dir) => read(`${dir}/**/*.{ts,tsx,css}`)),
		)
	)
		.flat()
		.filter((file) => isShipped(file.path));
	const context = [
		...(await read("{apps,packages}/*/src/**/*.{ts,tsx,css}")),
		...(await read("{apps,packages}/*/package.json")),
	];
	const report = formatReport(scanAnimationCost(targets, context));
	if (report) console.error(report);
	expect(report).toBe("");
});
