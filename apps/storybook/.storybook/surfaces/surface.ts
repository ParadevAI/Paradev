import desktopCss from "./desktop.css?inline";
import webCss from "./web.css?inline";

export type Surface = "web" | "desktop";

const STYLESHEETS: Record<Surface, string> = {
	web: webCss,
	desktop: desktopCss,
};

const STYLE_ELEMENT_ID = "storybook-surface";
const DESKTOP_TITLE_PREFIXES = ["Desktop/", "Panes/"];

export function surfaceOfStory(story: {
	title: string;
	parameters: { surface?: Surface };
}): Surface {
	if (story.parameters.surface) return story.parameters.surface;
	return DESKTOP_TITLE_PREFIXES.some((prefix) => story.title.startsWith(prefix))
		? "desktop"
		: "web";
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
