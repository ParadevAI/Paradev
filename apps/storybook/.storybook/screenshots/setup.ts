import { afterEach, beforeEach, expect } from "vitest";
import { page } from "vitest/browser";
import { freezeTime } from "../../../desktop/src/renderer/lib/storybook/freezeTime";
import { applySurface, currentSurface } from "../surfaces/surface";

const STORY_NOW = new Date("2026-11-18T12:30:00.000Z");
const THEMES = ["dark", "light"] as const;

let restoreTime: (() => void) | undefined;

beforeEach(() => {
	restoreTime = freezeTime(STORY_NOW);
});

afterEach(async (context) => {
	try {
		const story = (context as { story?: { storyName: string } }).story;
		if (!story) return;
		const component = context.task.file.name
			.split("/")
			.at(-1)
			?.replace(/\.stories\.tsx?$/, "");
		const frame =
			document.querySelector<HTMLElement>("[data-story-frame]") ??
			document.body;
		frame.style.minHeight = "0";
		const surface = currentSurface() ?? "web";
		const failures: unknown[] = [];
		for (const theme of THEMES) {
			applySurface(surface, theme === "dark");
			await expect
				.element(page.elementLocator(frame))
				.toMatchScreenshot(`${component}/${story.storyName}-${theme}`, {
					screenshotOptions: { animations: "disabled", caret: "hide" },
				})
				.catch((error: unknown) => failures.push(error));
		}
		if (failures.length === 1) throw failures[0];
		if (failures.length > 1)
			throw new AggregateError(failures, "Both themes changed");
	} finally {
		restoreTime?.();
	}
});
