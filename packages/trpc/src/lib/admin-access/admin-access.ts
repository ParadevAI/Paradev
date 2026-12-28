import { db } from "@superset/db/client";
import { staffMembers } from "@superset/db/schema";
import { isStaffEmail } from "@superset/shared/constants";
import { eq } from "drizzle-orm";

export async function isStaffMember(userId: string): Promise<boolean> {
	const [row] = await db
		.select({ userId: staffMembers.userId })
		.from(staffMembers)
		.where(eq(staffMembers.userId, userId))
		.limit(1);
	return row !== undefined;
}

/**
 * A company address proves nothing by itself: invitations and preview sign-up
 * can create one, and shared accounts such as the store review login have one.
 * Admin access needs a row in `auth.staff_members` too. Local development has
 * no such rows and skips both checks so test accounts work.
 */
export async function hasAdminAccess(
	user: { id: string; email: string; emailVerified: boolean },
	nodeEnv = process.env.NODE_ENV,
	isListed: (userId: string) => Promise<boolean> = isStaffMember,
): Promise<boolean> {
	if (!isStaffEmail(user.email)) return false;
	if (nodeEnv === "development") return true;
	return user.emailVerified && (await isListed(user.id));
}
