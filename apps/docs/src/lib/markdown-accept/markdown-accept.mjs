const anyCase = (text) =>
	text.replace(/[a-z]/g, (letter) => `[${letter}${letter.toUpperCase()}]`);

const PARAMETER = '(?:"[^"]*"|[^",;])*';
const ZERO_QUALITY = "\\s*[qQ]\\s*=\\s*0(?:\\.0*)?\\s*(?:[,;]|$)";

/**
 * Value of a next.config `has` header condition, which Next.js anchors at both
 * ends and matches with case: an Accept header that lists text/markdown with a
 * quality above zero.
 */
export const ACCEPTS_MARKDOWN_PATTERN = [
	'(?:(?:"[^"]*"|[^",])*,)*',
	`\\s*${anyCase("text/markdown")}\\s*`,
	`(?:;(?!${ZERO_QUALITY})${PARAMETER})*`,
	"(?:,.*)?",
].join("");
