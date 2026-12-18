import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth";

export const CHAT_SEND_MODES = ["steer", "queue"] as const;
export type ChatSendMode = (typeof CHAT_SEND_MODES)[number];

/**
 * A person's account-wide settings, the same on every device and readable by
 * the server. No row means the defaults.
 */
export const userSettings = pgTable("user_settings", {
	userId: uuid("user_id")
		.primaryKey()
		.references(() => users.id, { onDelete: "cascade" }),
	experimentalChat: boolean("experimental_chat").notNull().default(false),
	cloudOnboarded: boolean("cloud_onboarded").notNull().default(false),
	chatSendMode: text("chat_send_mode", { enum: CHAT_SEND_MODES })
		.notNull()
		.default("steer"),
	namingInstructions: text("naming_instructions"),
	updatedAt: timestamp("updated_at", { withTimezone: true })
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date()),
});

export type SelectUserSettings = typeof userSettings.$inferSelect;
