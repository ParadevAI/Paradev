import path from "node:path";
import babel from "@rolldown/plugin-babel";
import type { StorybookConfig } from "@storybook/react-vite";
import tailwindcss from "@tailwindcss/vite";
import reactPlugin from "@vitejs/plugin-react";
import type { Plugin, PluginOption } from "vite";
import {
	STAND_IN_DIRECTORY,
	STAND_INS,
	WEB_TITLE_PREFIX,
} from "../../web/src/lib/storybook/standIns";
import { automationStandIns } from "./automationStandIns";

const STORY_FILES = "**/*.stories.@(ts|tsx)";

function isReactPlugin(plugin: PluginOption): boolean {
	return (
		typeof plugin === "object" &&
		plugin !== null &&
		"name" in plugin &&
		String(plugin.name).startsWith("vite:react")
	);
}

function withoutReactPlugin(plugins: PluginOption[]): PluginOption[] {
	return plugins
		.map((plugin) =>
			Array.isArray(plugin) ? withoutReactPlugin(plugin) : plugin,
		)
		.filter((plugin) => !isReactPlugin(plugin));
}

const WEB_SOURCE = path.join(import.meta.dirname, "../../web/src");

// apps/web runs on Next.js; its stories get stand-ins for the Next and app modules that need a server.
function webStandIns(): Plugin {
	return {
		name: "web-stand-ins",
		enforce: "pre",
		resolveId(source, importer) {
			if (!importer) return null;
			const alias = source.startsWith(".")
				? `@/${path.relative(WEB_SOURCE, path.resolve(path.dirname(importer), source))}`
				: source;
			const standIn = STAND_INS[alias];
			if (!standIn) return null;
			if (!importer.startsWith(WEB_SOURCE)) return null;
			if (importer.startsWith(STAND_IN_DIRECTORY)) return null;
			return path.join(STAND_IN_DIRECTORY, standIn);
		},
	};
}

const config: StorybookConfig = {
	stories: [
		{ directory: "../../../packages/ui/src", files: STORY_FILES },
		{ directory: "../../../packages/chat-ui/src", files: STORY_FILES },
		{ directory: "../../../packages/panes/src", files: STORY_FILES },
		{
			directory: "../../desktop/src/renderer",
			files: STORY_FILES,
			titlePrefix: "Desktop",
		},
		{
			directory: "../../web/src",
			files: STORY_FILES,
			titlePrefix: WEB_TITLE_PREFIX,
		},
	],
	addons: ["@storybook/addon-a11y", "@storybook/addon-vitest"],
	previewAnnotations: (entries = []) => [
		...entries,
		path.join(
			import.meta.dirname,
			"../../desktop/src/renderer/lib/storybook/preview.tsx",
		),
		path.join(STAND_IN_DIRECTORY, "preview.tsx"),
	],
	framework: "@storybook/react-vite",
	staticDirs: [
		"../../desktop/src/resources/public",
		"../../web/public",
		{ from: "./fixtures", to: "/fixtures" },
	],
	viteFinal: (viteConfig) => {
		viteConfig.optimizeDeps = {
			...viteConfig.optimizeDeps,
			exclude: [...(viteConfig.optimizeDeps?.exclude ?? []), "smol-toml"],
		};
		// Storybook adds its own React plugin; ours replaces it rather than stacking on it.
		viteConfig.plugins = [
			webStandIns(),
			{
				name: "desktop-workspace-stand-ins",
				enforce: "pre",
				resolveId(source, importer) {
					if (source === "renderer/hooks/useUpgradeAction") {
						return path.resolve(
							import.meta.dirname,
							"../../desktop/src/renderer/lib/storybook/StoryUpgradeAction/index.ts",
						);
					}
					if (
						source.endsWith("/useOrganizationRole") &&
						!importer?.includes("/StoryOrganizationRole/")
					) {
						return path.resolve(
							import.meta.dirname,
							"../../desktop/src/renderer/lib/storybook/StoryOrganizationRole/index.ts",
						);
					}
					if (source === "renderer/lib/host-event-bus") {
						return path.resolve(
							import.meta.dirname,
							"../../desktop/src/renderer/lib/storybook/offlineEventBus.ts",
						);
					}
					if (
						source ===
							"renderer/routes/_authenticated/_dashboard/hooks/usePageHeaderData" &&
						importer?.endsWith("/PagePaneTitle/PagePaneTitle.tsx")
					) {
						return path.resolve(
							path.dirname(importer),
							"../../../../components/RightPaneArea/storybook/usePageHeaderData.ts",
						);
					}
					if (
						source ===
							"renderer/routes/_authenticated/_dashboard/components/PageViewer" &&
						importer?.endsWith("/PagePane/PagePane.tsx")
					) {
						return path.resolve(
							path.dirname(importer),
							"../../../../components/RightPaneArea/storybook/PageViewer/PageViewer.tsx",
						);
					}
					return null;
				},
			},
			automationStandIns(),
			...withoutReactPlugin(viteConfig.plugins ?? []),
			tailwindcss(),
			reactPlugin(),
			babel({ plugins: ["@lingui/babel-plugin-lingui-macro"] }),
		];
		viteConfig.resolve = { ...viteConfig.resolve, tsconfigPaths: true };
		viteConfig.define = {
			...viteConfig.define,
			"process.env.NODE_ENV": JSON.stringify("development"),
			"process.env": {},
			"process.platform": JSON.stringify("darwin"),
		};
		const entries = viteConfig.optimizeDeps?.entries ?? [];
		viteConfig.optimizeDeps = {
			...viteConfig.optimizeDeps,
			entries: [
				...(typeof entries === "string" ? [entries] : entries),
				"../desktop/src/renderer/**/RightPaneArea.stories.tsx",
			],
		};
		return viteConfig;
	},
};

export default config;
