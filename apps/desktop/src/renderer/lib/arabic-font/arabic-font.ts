/** Family registered in renderer/arabic-font.css, limited to the Arabic blocks. */
export const ARABIC_FONT_FAMILY = "IBM Plex Sans Arabic";

const QUOTED_ARABIC_FONT_FAMILY = `"${ARABIC_FONT_FAMILY}"`;

const GENERIC_FAMILIES = new Set([
	"serif",
	"sans-serif",
	"monospace",
	"cursive",
	"fantasy",
	"system-ui",
	"ui-serif",
	"ui-sans-serif",
	"ui-monospace",
	"ui-rounded",
	"math",
	"emoji",
	"fangsong",
]);

/** Split a CSS font-family list on the commas that sit outside quotes. */
function splitFontFamilyList(cssValue: string): string[] {
	const families: string[] = [];
	let current = "";
	let quote: string | null = null;
	for (const ch of cssValue) {
		if (quote) {
			if (ch === quote) quote = null;
		} else if (ch === '"' || ch === "'") {
			quote = ch;
		} else if (ch === ",") {
			families.push(current.trim());
			current = "";
			continue;
		}
		current += ch;
	}
	families.push(current.trim());
	return families.filter(Boolean);
}

function unquote(family: string): string {
	return family.replace(/^["']|["']$/g, "");
}

/**
 * Add the bundled Arabic font to a font-family list, just before the first
 * generic family, so Arabic in a code font gets proper letterforms instead
 * of whatever the OS falls back to. Font matching runs per character and the
 * face only covers Arabic, so nothing else in the list changes.
 */
export function withArabicFallback(cssValue: string): string {
	const families = splitFontFamilyList(cssValue);
	const hasArabic = families.some(
		(f) => unquote(f).toLowerCase() === ARABIC_FONT_FAMILY.toLowerCase(),
	);
	if (hasArabic) return cssValue;
	const firstGeneric = families.findIndex((f) =>
		GENERIC_FAMILIES.has(f.toLowerCase()),
	);
	// Never ahead of the primary: a bare `monospace` stays first.
	const insertAt =
		firstGeneric === -1 ? families.length : Math.max(firstGeneric, 1);
	families.splice(insertAt, 0, QUOTED_ARABIC_FONT_FAMILY);
	return families.join(", ");
}
