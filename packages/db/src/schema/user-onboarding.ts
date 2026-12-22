import {
	index,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";
import { organizations, users } from "./auth";

export const ONBOARDING_FLOWS = ["pro"] as const;
export type OnboardingFlow = (typeof ONBOARDING_FLOWS)[number];

export const PRO_ONBOARDING_STEPS = ["github", "environment", "agent"] as const;
export type ProOnboardingStep = (typeof PRO_ONBOARDING_STEPS)[number];

/** A step, or `eligible`: the first time the person could use pro onboarding. */
export const PRO_ONBOARDING_RECORDS = [
	...PRO_ONBOARDING_STEPS,
	"eligible",
] as const;
export type ProOnboardingRecord = (typeof PRO_ONBOARDING_RECORDS)[number];

/**
 * The first time each onboarding step was met, per person and organization.
 * Insert only. The current state of a step is always derived from its source
 * table; emptying this table only sends each step's event once more.
 */
export const userOnboarding = pgTable(
	"user_onboarding",
	{
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		organizationId: uuid("organization_id")
			.notNull()
			.references(() => organizations.id, { onDelete: "cascade" }),
		flow: text({ enum: ONBOARDING_FLOWS }).notNull(),
		step: text({ enum: PRO_ONBOARDING_RECORDS }).notNull(),
		completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
	},
	(table) => [
		primaryKey({
			columns: [table.userId, table.organizationId, table.flow, table.step],
		}),
		index("user_onboarding_organization_id_idx").on(table.organizationId),
	],
);

export type InsertUserOnboarding = typeof userOnboarding.$inferInsert;
export type SelectUserOnboarding = typeof userOnboarding.$inferSelect;
