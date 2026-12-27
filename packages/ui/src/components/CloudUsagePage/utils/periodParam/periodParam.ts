/** The period's id for a link, or undefined for the newest, so the newest period keeps a plain URL. */
export function periodParam<TPeriod extends { id: string }>(
	periods: TPeriod[] | undefined,
	period: TPeriod | undefined,
): string | undefined {
	return period && period !== periods?.[0] ? period.id : undefined;
}

/** A custom range in the `period` param: its first and last billing day. */
export const rangeParam = (from: string, to: string) => `${from}..${to}`;

const isDay = (day: string) => {
	const at = Date.parse(`${day}T00:00:00Z`);
	return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === day;
};

/** The days of a `period` param that is a custom range, else undefined. */
export function parseRangeParam(param: string | undefined) {
	const [from, to, ...rest] = param?.split("..") ?? [];
	if (!from || !to || rest.length > 0) return undefined;
	if (!isDay(from) || !isDay(to) || from > to) return undefined;
	return { from, to };
}
