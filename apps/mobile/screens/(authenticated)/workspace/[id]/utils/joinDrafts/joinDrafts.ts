/** Text handed back to a composer goes after the draft already waiting there. */
export function joinDrafts(
	waiting: string | null | undefined,
	text: string,
): string {
	return waiting ? `${waiting}\n\n${text}` : text;
}
