import path from "node:path";
import babel from "@rolldown/plugin-babel";
import type { StorybookConfig } from "@storybook/react-vite";
import tailwindcss from "@tailwindcss/vite";
import reactPlugin from "@vitejs/plugin-react";
import type { PluginOption } from "vite";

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
	],
	addons: ["@storybook/addon-a11y", "@storybook/addon-vitest"],
	previewAnnotations: (entries = []) => [
		...entries,
		path.join(
			import.meta.dirname,
			"../../desktop/src/renderer/lib/storybook/preview.tsx",
		),
	],
	framework: "@storybook/react-vite",
	staticDirs: [
		"../../desktop/src/resources/public",
		{ from: "./fixtures", to: "/fixtures" },
	],
	viteFinal: (viteConfig) => {
		// Storybook adds its own React plugin; ours replaces it rather than stacking on it.
		viteConfig.plugins = [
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
		return viteConfig;
	},
};

export default config;
