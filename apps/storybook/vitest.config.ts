import path from "node:path";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { LayoutReportReporter } from "./.storybook/checks/layoutReport";

export default defineConfig({
	test: {
		reporters: ["default", new LayoutReportReporter()],
		projects: [
			{
				extends: true,
				plugins: [
					storybookTest({
						configDir: path.join(import.meta.dirname, ".storybook"),
					}),
				],
				test: {
					name: "storybook",
					browser: {
						enabled: true,
						headless: true,
						provider: playwright({}),
						instances: [{ browser: "chromium" }],
						viewport: { width: 1280, height: 800 },
					},
				},
			},
		],
	},
});
