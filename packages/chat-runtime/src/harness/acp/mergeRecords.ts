type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Merges nested records; `over` replaces any other value, arrays included. */
export function mergeRecords(
	base: UnknownRecord,
	over: UnknownRecord,
): UnknownRecord {
	const merged = { ...base };
	for (const [key, value] of Object.entries(over)) {
		const current = merged[key];
		merged[key] =
			isRecord(current) && isRecord(value)
				? mergeRecords(current, value)
				: value;
	}
	return merged;
}
