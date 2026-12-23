import { afterAll, beforeAll, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
const { chatsAgents, chatsGroups, organizations } = await import(
	"@superset/db/schema"
);
const { eq } = await import("drizzle-orm");
const { dbWakeLeases } = await import("./wake-lease");

const ORG = crypto.randomUUID();

async function newDev() {
	const [group] = await db
		.insert(chatsGroups)
		.values({ organizationId: ORG, kind: "group", title: "Lease" })
		.returning({ id: chatsGroups.id });
	if (!group) throw new Error("the group was not stored");
	const [dev] = await db
		.insert(chatsAgents)
		.values({
			organizationId: ORG,
			kind: "group",
			groupId: group.id,
			name: "Lease",
			color: "#F2B23E",
		})
		.returning({ id: chatsAgents.id });
	if (!dev) throw new Error("the Dev was not stored");
	return dev.id;
}

const leaseOf = async (devId: string) => {
	const [row] = await db
		.select({ until: chatsAgents.boxWakeUntil })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, devId));
	return row?.until ?? null;
};

const endLease = (devId: string) =>
	db
		.update(chatsAgents)
		.set({ boxWakeUntil: new Date(Date.now() - 60_000) })
		.where(eq(chatsAgents.id, devId));

beforeAll(async () => {
	await db.insert(organizations).values({
		id: ORG,
		name: "Lease Org",
		slug: `lease-org-${Date.now()}`,
	});
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
});

test("of servers that take a Dev's wake lease at once, one gets it, until its time is past", async () => {
	const devId = await newDev();

	const taken = await Promise.all(
		Array.from({ length: 5 }, () => dbWakeLeases.take(devId, 60_000)),
	);
	const held = taken.filter((until) => until !== null);
	expect(held).toHaveLength(1);
	expect(await leaseOf(devId)).toEqual(held[0] as Date);
	expect(await dbWakeLeases.take(devId, 60_000)).toBeNull();

	await endLease(devId);
	expect(await dbWakeLeases.take(devId, 60_000)).not.toBeNull();
});

test("a server ends only its own lease, not one that another server took after its time", async () => {
	const devId = await newDev();
	const first = await dbWakeLeases.take(devId, 60_000);
	if (!first) throw new Error("the first lease was not taken");
	await endLease(devId);
	const second = await dbWakeLeases.take(devId, 60_000);
	if (!second) throw new Error("the second lease was not taken");

	await dbWakeLeases.release(devId, first);
	expect(await leaseOf(devId)).toEqual(second);

	await dbWakeLeases.release(devId, second);
	expect(await leaseOf(devId)).toBeNull();
});

test("a lease for a Dev that is gone is refused with an error, so no server waits for it", async () => {
	await expect(dbWakeLeases.take(crypto.randomUUID(), 60_000)).rejects.toThrow(
		"the Dev is gone",
	);
});
