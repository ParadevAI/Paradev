// Sazabi stores sessions and client reports as empty records; it drops profiles.
const SAZABI_ITEM_TYPES = new Set([
	"event",
	"transaction",
	"span",
	"log",
	"check_in",
	"feedback",
]);

type EnvelopeLike = readonly [
	unknown,
	readonly (readonly [{ readonly type: string }, unknown])[],
];

export function isSazabiEnvelope(envelope: EnvelopeLike): boolean {
	return envelope[1].some(([header]) => SAZABI_ITEM_TYPES.has(header.type));
}
