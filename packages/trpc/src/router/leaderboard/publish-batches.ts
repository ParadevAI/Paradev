import { PUBLISH_MAX_DAYS } from "./schema";

function groupConsecutiveDays<T extends { day: string }>(
	rows: readonly T[],
): T[][] {
	const groups: T[][] = [];
	for (const row of rows) {
		const last = groups.at(-1);
		if (last?.[0]?.day === row.day) last.push(row);
		else groups.push([row]);
	}
	return groups;
}

export function chunkRows<T extends { day: string }>(
	rows: readonly T[],
	maxRows: number,
): T[][] {
	const chunks: T[][] = [];
	let current: T[] = [];

	for (const group of groupConsecutiveDays(rows)) {
		if (current.length > 0 && current.length + group.length > maxRows) {
			chunks.push(current);
			current = [];
		}
		for (const row of group) {
			if (current.length === maxRows) {
				chunks.push(current);
				current = [];
			}
			current.push(row);
		}
	}
	if (current.length > 0) chunks.push(current);

	return chunks;
}

export function publishBatches<
	Day extends { day: string },
	FactoryDay extends { day: string },
>(payload: {
	days: readonly Day[];
	factoryDays: readonly FactoryDay[];
}): { days: Day[]; factoryDays: FactoryDay[] }[] {
	const dayBatches = chunkRows(payload.days, PUBLISH_MAX_DAYS);
	const factoryBatches = chunkRows(payload.factoryDays, PUBLISH_MAX_DAYS);
	return Array.from(
		{ length: Math.max(dayBatches.length, factoryBatches.length) },
		(_, batch) => ({
			days: dayBatches[batch] ?? [],
			factoryDays: factoryBatches[batch] ?? [],
		}),
	);
}
