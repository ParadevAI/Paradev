export const META_DESCRIPTION_MAX_LENGTH = 160;

type Sentence = string | false | null | undefined;

export function fitMetaDescription(
	sentences: Array<Sentence | Sentence[]>,
	maxLength = META_DESCRIPTION_MAX_LENGTH,
): string {
	let description = "";
	for (const slot of sentences) {
		for (const sentence of Array.isArray(slot) ? slot : [slot]) {
			if (!sentence) continue;
			const next = description ? `${description} ${sentence}` : sentence;
			if (next.length <= maxLength) {
				description = next;
				break;
			}
		}
	}
	return description;
}
