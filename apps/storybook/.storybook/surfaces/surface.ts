import { WEB_TITLE_PREFIX } from "../../../web/src/lib/storybook/title-prefix";
import desktopCss from "./desktop.css?inline";
import webCss from "./web.css?inline";
import webAppCss from "./web-app.css?inline";

export type Surface = "web" | "webApp" | "desktop";

const STYLESHEETS: Record<Surface, string> = {
	web: webCss,
	webApp: webAppCss,
	desktop: desktopCss,
};

const STYLE_ELEMENT_ID = "storybook-surface";
const DESKTOP_TITLE_PREFIXES = ["Desktop/", "Panes/"];

export function surfaceOfStory(story: {
	title: string;
	parameters: { surface?: Surface };
}): Surface {
	if (story.parameters.surface) return story.parameters.surface;
	if (story.title.startsWith(`${WEB_TITLE_PREFIX}/`)) return "webApp";
	return DESKTOP_TITLE_PREFIXES.some((prefix) => story.title.startsWith(prefix))
		? "desktop"
		: "web";
}

export function currentSurface(): Surface | undefined {
	return document.getElementById(STYLE_ELEMENT_ID)?.dataset.surface as
		| Surface
		| undefined;
}

export function applySurface(surface: Surface, isDark: boolean): void {
	let style = document.getElementById(STYLE_ELEMENT_ID);
	if (!style) {
		style = document.createElement("style");
		style.id = STYLE_ELEMENT_ID;
		document.head.appendChild(style);
	}
	if (style.dataset.surface !== surface) {
		style.textContent = STYLESHEETS[surface];
		style.dataset.surface = surface;
	}
	const root = document.documentElement;
	root.classList.toggle("dark", isDark);
	root.classList.toggle("light", surface === "desktop" && !isDark);
}
