const MIN_TEXT_WIDTH_PX = 100;
const MIN_TEXT_CHARS = 24;
const SLACK_PX = 1;

function scrollsX(element: Element): boolean {
	const overflow = getComputedStyle(element).overflowX;
	return overflow === "auto" || overflow === "scroll";
}

/** A box that clips, or a card drawn with a border on both sides. */
function isBox(element: Element): boolean {
	const style = getComputedStyle(element);
	if (style.overflowX !== "visible") return true;
	return (
		Number.parseFloat(style.borderLeftWidth) > 0 &&
		Number.parseFloat(style.borderRightWidth) > 0
	);
}

function ownText(element: Element): string {
	let text = "";
	for (const node of element.childNodes) {
		if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? "";
	}
	return text.trim();
}

function describe(element: Element): string {
	const text = (element.textContent ?? "").trim().slice(0, 40);
	const classes = (element.getAttribute("class") ?? "").slice(0, 60);
	return `<${element.tagName.toLowerCase()} class="${classes}"> "${text}"`;
}

/**
 * Elements that leave the card or clipping box around them, and text
 * squeezed so thin it wraps a word per line. Content inside a scroll
 * container may be wider.
 */
export function layoutProblems(root: Element): string[] {
	const problems: string[] = [];
	for (const element of root.querySelectorAll("*")) {
		const rect = element.getBoundingClientRect();
		if (rect.width === 0 && rect.height === 0) continue;
		const style = getComputedStyle(element);
		if (style.position === "absolute" || style.position === "fixed") continue;
		let clip = element.parentElement;
		while (clip && clip !== root && !isBox(clip)) clip = clip.parentElement;
		if (clip && !scrollsX(clip)) {
			const box = clip.getBoundingClientRect();
			if (rect.right > box.right + SLACK_PX || rect.left < box.left - SLACK_PX)
				problems.push(`outside its box: ${describe(element)}`);
		}
		const text = ownText(element);
		if (
			text.length >= MIN_TEXT_CHARS &&
			style.whiteSpace !== "nowrap" &&
			rect.width < MIN_TEXT_WIDTH_PX
		)
			problems.push(
				`squeezed to ${Math.round(rect.width)}px: ${describe(element)}`,
			);
	}
	return problems;
}

export function hasPageScrollX(): boolean {
	return document.documentElement.scrollWidth > window.innerWidth + SLACK_PX;
}
