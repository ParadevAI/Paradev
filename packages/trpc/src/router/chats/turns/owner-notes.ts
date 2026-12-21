import { db } from "@superset/db/client";
import { chatsOwnerNotes } from "@superset/db/schema";
import { eq } from "drizzle-orm";

/** Where the in-box loop keeps the notes, under the Dev's folder; a function turn imports it once. */
export const OWNER_NOTES_FILE = "memory/you.md";

/** As much as a prompt takes of the Dev's files. */
export const OWNER_NOTES_MAX = 64 * 1024;

/** The Dev's stored notes; null when they were not yet moved from its folder. */
export async function storedOwnerNotes(
	agentId: string,
): Promise<string | null> {
	const [row] = await db
		.select({ text: chatsOwnerNotes.text })
		.from(chatsOwnerNotes)
		.where(eq(chatsOwnerNotes.agentId, agentId));
	return row?.text ?? null;
}

/**
 * Stores the folder's notes when the Dev has none stored, and returns what is
 * stored. A second import changes nothing.
 */
export async function importOwnerNotes(
	agentId: string,
	fromFolder: string | null,
): Promise<string> {
	const [inserted] = await db
		.insert(chatsOwnerNotes)
		.values({
			agentId,
			text: (fromFolder ?? "").trim().slice(0, OWNER_NOTES_MAX),
		})
		.onConflictDoNothing()
		.returning({ text: chatsOwnerNotes.text });
	return inserted?.text ?? (await storedOwnerNotes(agentId)) ?? "";
}

export async function saveOwnerNotes(agentId: string, text: string) {
	const notes = text.trim().slice(0, OWNER_NOTES_MAX);
	await db
		.insert(chatsOwnerNotes)
		.values({ agentId, text: notes })
		.onConflictDoUpdate({
			target: chatsOwnerNotes.agentId,
			set: { text: notes },
		});
}
