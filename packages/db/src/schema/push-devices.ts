import { sql } from "drizzle-orm";
import {
	index,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";

/** A phone that asked for push notifications, one row per user and install. */
export const pushDevices = pgTable(
	"push_devices",
	{
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		/** Made by the app on its first registration; a reinstall gets a new one. */
		deviceId: uuid("device_id").notNull(),
		/** Expo push token. Unique, so a phone only ever notifies its last account. */
		token: text().notNull().unique(),
		/** BCP 47 tag the push text is written in. */
		locale: text().notNull(),
		/** Workspaces pinned on the phone; the user's own notify without being here. */
		followedWorkspaceIds: uuid("followed_workspace_ids")
			.array()
			.notNull()
			.default(sql`'{}'::uuid[]`),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(table) => [
		primaryKey({ columns: [table.userId, table.deviceId] }),
		index("push_devices_followed_workspace_ids_idx").using(
			"gin",
			table.followedWorkspaceIds,
		),
	],
);

export type SelectPushDevice = typeof pushDevices.$inferSelect;
