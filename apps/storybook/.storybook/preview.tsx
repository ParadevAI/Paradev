import { I18nProvider } from "@lingui/react";
import type { Preview } from "@storybook/react-vite";
import {
	i18n,
	initI18n,
	initI18nAsync,
	isSupportedLocale,
	LOCALE_LABELS,
	SUPPORTED_LOCALES,
} from "@superset/i18n";
import { TooltipProvider } from "@superset/ui/tooltip";
import { defaultLayoutChecks } from "./checks/defaultLayoutChecks";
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
		locale: {
			description: "Language of the story",
			toolbar: {
				title: "Locale",
				icon: "globe",
				items: SUPPORTED_LOCALES.map((locale) => ({
					value: locale,
					title: LOCALE_LABELS[locale],
					right: locale,
				})),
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
		locale: "en",
	},
	loaders: [
		async ({ globals }) => {
			const locale = isSupportedLocale(globals.locale) ? globals.locale : "en";
			await initI18nAsync(locale);
			document.documentElement.lang = i18n.locale;
			return {};
		},
	],
	afterEach: [defaultLayoutChecks],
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
						<div
							className="min-h-screen bg-background p-6 text-foreground"
							data-story-frame
						>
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
