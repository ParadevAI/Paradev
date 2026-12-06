import { I18nProvider } from "@lingui/react";
import type { Preview } from "@storybook/react-vite";
import { i18n, initI18n } from "@superset/i18n";
import { TooltipProvider } from "@superset/ui/tooltip";
import { applySurface, surfaceOfStory } from "./surfaces/surface";

initI18n("en");

const preview: Preview = {
	globalTypes: {
		theme: {
			description: "Color theme",
			toolbar: {
				title: "Theme",
				icon: "mirror",
				items: ["dark", "light"],
				dynamicTitle: true,
			},
		},
		shell: {
			description: "Settings shell whose content width a page story uses",
			toolbar: {
				title: "Shell",
				icon: "browser",
				items: ["web", "desktop"],
				dynamicTitle: true,
			},
		},
	},
	initialGlobals: {
		theme: "dark",
		shell: "web",
	},
	decorators: [
		(Story, context) => {
			const surface = surfaceOfStory(context);
			applySurface(surface, context.globals.theme !== "light");
			if (surface !== "desktop") {
				return (
					<I18nProvider i18n={i18n}>
						<Story />
					</I18nProvider>
				);
			}
			return (
				<I18nProvider i18n={i18n}>
					<TooltipProvider>
						<div className="min-h-screen bg-background p-6 text-foreground">
							<Story />
						</div>
					</TooltipProvider>
				</I18nProvider>
			);
		},
	],
	parameters: {
		layout: "fullscreen",
		backgrounds: { disable: true },
		a11y: { test: "todo" },
	},
};

export default preview;
