interface Box {
	top: number;
	left: number;
	width: number;
	height: number;
}

interface CoverDocument {
	body: { children: ArrayLike<Element> };
	elementFromPoint: (x: number, y: number) => Element | null;
}

// Resize handles reach a short way into a pane from its edges.
const INSET = 24;
const FRACTIONS = [0, 0.5, 1];
const PORTAL_DEPTH = 2;

function intersects(a: Box, b: Box): boolean {
	return (
		b.width > 0 &&
		b.height > 0 &&
		b.left < a.left + a.width &&
		b.left + b.width > a.left &&
		b.top < a.top + a.height &&
		b.top + b.height > a.top
	);
}

function paints(element: Element): boolean {
	const style = getComputedStyle(element);
	return style.visibility !== "hidden" && style.display !== "none";
}

function portalCovers(element: Element, box: Box, depth: number): boolean {
	if (!paints(element)) return false;
	const rect = element.getBoundingClientRect();
	if (rect.width > 0 && rect.height > 0) return intersects(box, rect);
	if (depth === 0) return false;
	return Array.from(element.children).some((child) =>
		portalCovers(child, box, depth - 1),
	);
}

/**
 * A native view paints above the whole document, so the page must give way
 * when host UI is drawn over its pane: an element of the pane tree that
 * takes the pointer there, or a body-level layer (a menu, a dialog, a
 * tooltip) that overlaps it.
 */
export function isPaneCovered(
	doc: CoverDocument,
	placeholder: Element,
	box: Box,
	appRoots: Element[],
): boolean {
	for (const fx of FRACTIONS) {
		for (const fy of FRACTIONS) {
			const insetX = Math.min(INSET, box.width / 4);
			const insetY = Math.min(INSET, box.height / 4);
			const x = box.left + insetX + (box.width - 2 * insetX) * fx;
			const y = box.top + insetY + (box.height - 2 * insetY) * fy;
			const hit = doc.elementFromPoint(x, y);
			if (hit && hit !== placeholder && !placeholder.contains(hit)) return true;
		}
	}
	for (const layer of Array.from(doc.body.children)) {
		if (appRoots.some((root) => root === layer)) continue;
		if (layer.tagName === "SCRIPT" || layer.tagName === "STYLE") continue;
		if (portalCovers(layer, box, PORTAL_DEPTH)) return true;
	}
	return false;
}
