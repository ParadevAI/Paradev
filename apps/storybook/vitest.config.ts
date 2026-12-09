import path from "node:path";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { LayoutReportReporter } from "./.storybook/checks/layoutReport";

const configDir = path.join(import.meta.dirname, ".storybook");
const viewport = { width: 1280, height: 800 };

export default defineConfig({
	test: {
		reporters: ["default", new LayoutReportReporter()],
		projects: [
			{
				extends: true,
				plugins: [storybookTest({ configDir })],
				test: {
					name: "storybook",
					browser: {
						enabled: true,
						headless: true,
						provider: playwright({}),
						instances: [{ browser: "chromium" }],
						viewport,
					},
				},
			},
			{
				extends: true,
				plugins: [
					storybookTest({ configDir, tags: { include: ["screenshot"] } }),
				],
				test: {
					name: "screenshots",
					api: { allowWrite: true },
					setupFiles: [path.join(configDir, "screenshots/setup.ts")],
					browser: {
						enabled: true,
						headless: true,
						provider: playwright({
							contextOptions: {
								reducedMotion: "reduce",
								timezoneId: "UTC",
								locale: "en-US",
							},
						}),
						instances: [{ browser: "chromium" }],
						viewport,
						expect: {
							toMatchScreenshot: {
								resolveScreenshotPath: ({ arg, ext, platform, root }) =>
									path.join(
										root,
										"__screenshots__",
										process.env.CI === "true" ? platform : `local-${platform}`,
										`${arg}${ext}`,
									),
								resolveDiffPath: ({ arg, ext, root }) =>
									path.join(root, "screenshot-diffs", `${arg}${ext}`),
							},
						},
					},
				},
			},
		],
	},
});
