const FULL_WIDTH_CHARACTER =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]/u;
const CYRILLIC_CHARACTER = /\p{Script=Cyrillic}/u;

function characterWidthInEm(character: string): number {
	if (FULL_WIDTH_CHARACTER.test(character)) return 1;
	if (CYRILLIC_CHARACTER.test(character)) return 0.6;
	return 0.5;
}

/** Widest line of the headline, estimated so that the type size can fit it. */
export function headlineWidthInEm(lines: string[]): number {
	return Math.max(
		...lines.map((line) =>
			[...line].reduce(
				(width, character) => width + characterWidthInEm(character),
				0,
			),
		),
	);
}
