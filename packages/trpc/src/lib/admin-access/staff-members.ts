import { db } from "@superset/db/client";
import { staffMembers } from "@superset/db/schema";
import { eq } from "drizzle-orm";

export async function isStaffMember(userId: string): Promise<boolean> {
	const [row] = await db
		.select({ userId: staffMembers.userId })
		.from(staffMembers)
		.where(eq(staffMembers.userId, userId))
		.limit(1);
	return row !== undefined;
}
