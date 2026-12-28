import { pgSchema, timestamp, uuid } from "drizzle-orm/pg-core";

/** Staff-only data. Nothing in the product writes it; rows are added with SQL. */
export const adminSchema = pgSchema("admin");

export const staffMembers = adminSchema.table("staff_members", {
	userId: uuid("user_id").primaryKey(),
	addedByUserId: uuid("added_by_user_id"),
	createdAt: timestamp("created_at", { withTimezone: true })
		.defaultNow()
		.notNull(),
});
