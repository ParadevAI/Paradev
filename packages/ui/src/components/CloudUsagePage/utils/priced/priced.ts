import type { CloudPages, CloudQuery } from "../../types";

/** Null only when the included total itself is not known. */
type KeepsNull = "includedUsd";

/** A router output with every dollar field present: `usageUsd`, `usedUsd`, `usd` and the rest. */
export type Priced<T> = T extends Date
	? T
	: T extends readonly (infer Item)[]
		? Priced<Item>[]
		: T extends object
			? {
					[K in keyof T]: K extends KeepsNull
						? T[K]
						: K extends `${string}Usd` | "usd"
							? Exclude<T[K], null>
							: Priced<T[K]>;
				}
			: T;

const isDollars = (key: string) => key === "usd" || key.endsWith("Usd");

/** `value` itself when every dollar field in it is present, else null. */
export function priced<T>(value: T): Priced<T> | null {
	const check = (node: unknown): boolean => {
		if (Array.isArray(node)) return node.every(check);
		if (node === null || typeof node !== "object" || node instanceof Date)
			return true;
		const record = node as Record<string, unknown>;
		return Object.entries(record).every(([key, item]) =>
			key === "includedUsd"
				? item !== null || record.includedGbHours === null
				: isDollars(key)
					? item !== null
					: check(item),
		);
	};
	return check(value) ? (value as Priced<T>) : null;
}

/** Usage without prices is a load failure, unless the plan is unlimited: Autumn allows no price on it. */
export function pricedQuery<T>(
	query: CloudQuery<T>,
	unlimited: boolean,
): CloudQuery<T> {
	const data =
		query.data === undefined || unlimited
			? query.data
			: priced(query.data) === null
				? undefined
				: query.data;
	return {
		data,
		isError: query.isError || (query.data !== undefined && data === undefined),
		refetch: query.refetch,
	};
}

export function pricedPages<T>(
	query: CloudPages<T>,
	unlimited: boolean,
): CloudPages<T> {
	const all =
		unlimited || query.data?.pages.every((page) => priced(page) !== null);
	return {
		...query,
		data: all ? query.data : undefined,
		isError: query.isError || (query.data !== undefined && !all),
	};
}
