import type { StorySession } from "./story-context";

export const STORY_NOW = new Date("2026-11-18T15:30:00.000Z");
export const STORY_USER_ID = "user_8f2c1a";
export const STORY_ORGANIZATION_ID = "org_northwind";

export const STORY_SESSION = {
	user: {
		id: STORY_USER_ID,
		name: "Maya Chen",
		email: "maya@northwind.dev",
		emailVerified: true,
		image: null,
		createdAt: new Date("2025-03-02T09:00:00.000Z"),
		updatedAt: new Date("2026-11-01T09:00:00.000Z"),
		onboardedAt: new Date("2025-03-02T09:10:00.000Z"),
		deletionRequestedAt: null,
	},
	session: {
		id: "session_41d9",
		userId: STORY_USER_ID,
		token: "story-session-token",
		expiresAt: new Date("2026-12-18T15:30:00.000Z"),
		createdAt: STORY_NOW,
		updatedAt: STORY_NOW,
		activeOrganizationId: STORY_ORGANIZATION_ID,
		organizationIds: [STORY_ORGANIZATION_ID],
		role: "owner",
		plan: "pro",
	},
} as unknown as StorySession;
