import { type Column, getTableColumns, type Table } from "drizzle-orm";
import type { z } from "zod";

const VALUES: Record<string, unknown> = {
	string: "text",
	number: 1,
	date: new Date(0),
};

/** A row with every column of `table` set, or with every nullable one null. */
export function tableRow<T extends Table>(
	table: T,
	nullables: "set" | "null",
): T["$inferSelect"] {
	const columns: [string, Column][] = Object.entries(getTableColumns(table));
	return Object.fromEntries(
		columns.map(([key, column]) => [
			key,
			nullables === "null" && !column.notNull
				? null
				: (column.enumValues?.[0] ?? VALUES[column.dataType]),
		]),
	) as T["$inferSelect"];
}

/** What `procedure` answers when its handler returns `data`. */
export function throughOutput(procedure: unknown, data: unknown) {
	return (procedure as { _def: { output: z.ZodType } })._def.output.parse(data);
}
