import { type SQL, sql } from "drizzle-orm";

/**
 * What a thread's turn left for a person: a question, an event it reported as
 * told, a task it put back to do, or its error.
 */
export type Asks = "asked" | "told" | "blocked" | "failed";

/** Starts the prompt of a turn that tells the main chat; the thread turns it is for follow, as `<id>:<asks>`. */
export const MARK = "threads-need-a-person:";
const ID_CHARS = 36;

export const entryOf = (turnId: string, asks: Asks) => `${turnId}:${asks}`;

export const entriesOf = (prompt: string) =>
	prompt
		.slice(MARK.length)
		.split(",")
		.map((entry) => ({
			turnId: entry.slice(0, ID_CHARS),
			asks: entry.slice(ID_CHARS + 1) as Asks,
		}));

/** The ids of `entriesOf` as rows of `id`; none for the prompt of another turn. */
export const entryIdsIn = (prompt: SQL) => sql`
	select left(entry, ${sql.raw(String(ID_CHARS))})::uuid as id
	from unnest(string_to_array(substr(${prompt}, ${sql.raw(String(MARK.length + 1))}), ',')) entry
	where ${prompt} like ${`${MARK}%`}`;
