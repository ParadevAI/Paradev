import { appendFileSync } from "node:fs";
import path from "node:path";
import type { Reporter, TestModule } from "vitest/node";
import type { LayoutProblem } from "../../../desktop/src/renderer/lib/storybook/layoutChecks";
import { LAYOUT_CHECKS_BLOCK, LAYOUT_REPORT_TYPE } from "./config";

const REPO_ROOT = path.join(import.meta.dirname, "../../../..");

interface StoryProblems {
	storyId: string;
	packageName: string;
	problems: LayoutProblem[];
}

function packageOf(file: string): string {
	const [area, name] = path.relative(REPO_ROOT, file).split(path.sep);
	return area && name ? `${area}/${name}` : file;
}

function collect(testModules: ReadonlyArray<TestModule>): StoryProblems[] {
	const stories: StoryProblems[] = [];
	for (const testModule of testModules) {
		for (const test of testModule.children.allTests()) {
			const meta = test.meta() as {
				storyId?: string;
				reports?: { type: string; result: unknown }[];
			};
			const report = meta.reports?.find((r) => r.type === LAYOUT_REPORT_TYPE);
			if (!meta.storyId || !report) continue;
			stories.push({
				storyId: meta.storyId,
				packageName: packageOf(testModule.moduleId),
				problems: report.result as LayoutProblem[],
			});
		}
	}
	return stories.sort(
		(a, b) =>
			a.packageName.localeCompare(b.packageName) ||
			a.storyId.localeCompare(b.storyId),
	);
}

function countByPackage(stories: StoryProblems[]): Map<string, number> {
	const counts = new Map<string, number>();
	for (const story of stories) {
		counts.set(story.packageName, (counts.get(story.packageName) ?? 0) + 1);
	}
	return counts;
}

function terminalSummary(stories: StoryProblems[]): string {
	const lines = [
		"",
		`Layout checks (report only): ${stories.length} stories fail. Set LAYOUT_CHECKS_BLOCK in apps/storybook/.storybook/checks/config.ts to make them fail the run.`,
	];
	for (const [name, count] of countByPackage(stories)) {
		lines.push("", `${name}: ${count} stories`);
		for (const story of stories) {
			if (story.packageName !== name) continue;
			for (const problem of story.problems) {
				lines.push(`  ${story.storyId}  ${problem.check}  ${problem.element}`);
			}
		}
	}
	return `${lines.join("\n")}\n`;
}

function cell(text: string): string {
	return text.replaceAll("|", "\\|").replaceAll("\n", " ");
}

function markdownSummary(stories: StoryProblems[]): string {
	const lines = [
		"## Layout checks (report only)",
		"",
		`${stories.length} stories fail the default layout checks.`,
		"",
		"| Package | Stories |",
		"| --- | --- |",
		...[...countByPackage(stories)].map(([name, n]) => `| ${name} | ${n} |`),
		"",
		"<details><summary>Every problem</summary>",
		"",
		"| Story | Check | Element |",
		"| --- | --- | --- |",
	];
	for (const story of stories) {
		for (const problem of story.problems) {
			lines.push(
				`| ${story.storyId} | ${problem.check} | ${cell(problem.element)} |`,
			);
		}
	}
	lines.push("", "</details>", "");
	return lines.join("\n");
}

/** Prints the problems that the default layout checks found, at the end of the run. */
export class LayoutReportReporter implements Reporter {
	onTestRunEnd(testModules: ReadonlyArray<TestModule>) {
		if (LAYOUT_CHECKS_BLOCK) return;
		const stories = collect(testModules);
		if (stories.length === 0) return;
		process.stdout.write(terminalSummary(stories));
		const summaryFile = process.env.GITHUB_STEP_SUMMARY;
		if (summaryFile) appendFileSync(summaryFile, markdownSummary(stories));
	}
}
