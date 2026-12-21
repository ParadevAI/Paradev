import { afterAll, beforeAll, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
const { chatsAgents, organizations, users } = await import(
	"@superset/db/schema"
);
const { eq } = await import("drizzle-orm");
const { importOwnerNotes, saveOwnerNotes, storedOwnerNotes } = await import(
	"./owner-notes"
);

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const suffix = Date.now();

async function newDev() {
	const [dev] = await db
		.insert(chatsAgents)
		.values({
			organizationId: ORG,
			kind: "custom",
			name: "Notes",
			color: "#F2B23E",
			ownerUserId: OWNER,
		})
		.returning({ id: chatsAgents.id });
	if (!dev) throw new Error("the Dev was not stored");
	return dev.id;
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Notes Org", slug: `notes-org-${suffix}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `notes-${suffix}@example.com`,
		organizationIds: [ORG],
	});
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

test("the folder's notes are imported once: a second import, or one after an update, changes nothing", async () => {
	const devId = await newDev();
	expect(await storedOwnerNotes(devId)).toBeNull();
	expect(await importOwnerNotes(devId, "- Mornings.\n")).toBe("- Mornings.");
	expect(await importOwnerNotes(devId, "- Evenings.")).toBe("- Mornings.");
	await saveOwnerNotes(devId, "- Lunch.");
	expect(await importOwnerNotes(devId, "- Evenings.")).toBe("- Lunch.");
	expect(await storedOwnerNotes(devId)).toBe("- Lunch.");
});

test("a Dev with no notes file has empty notes stored, so its folder is not read again", async () => {
	const devId = await newDev();
	expect(await importOwnerNotes(devId, null)).toBe("");
	expect(await storedOwnerNotes(devId)).toBe("");
});
