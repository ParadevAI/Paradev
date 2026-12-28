const ID_DIGITS = 32;

/** The lowest and the highest id that start with `prefix`, so the primary key finds them; null when it is longer than an id. */
export function messageIdRange(prefix: string): [string, string] | null {
	const digits = prefix.replaceAll("-", "");
	return digits.length > ID_DIGITS
		? null
		: [digits.padEnd(ID_DIGITS, "0"), digits.padEnd(ID_DIGITS, "f")];
}
