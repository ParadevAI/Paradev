import { db } from "@superset/db/client";
import { type ChatSendMode, userSettings } from "@superset/db/schema";
import { eq } from "drizzle-orm";

export interface UserSettings {
	experimentalChat: boolean;
	cloudOnboarded: boolean;
	chatSendMode: ChatSendMode;
	namingInstructions: string | null;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
	experimentalChat: false,
	cloudOnboarded: false,
	chatSendMode: "steer",
	namingInstructions: null,
};

export const MAX_NAMING_INSTRUCTIONS_LENGTH = 2000;

export async function loadUserSettings(userId: string): Promise<UserSettings> {
	const row = await db.query.userSettings.findFirst({
		where: eq(userSettings.userId, userId),
		columns: {
			experimentalChat: true,
			cloudOnboarded: true,
			chatSendMode: true,
			namingInstructions: true,
		},
	});
	return row ?? DEFAULT_USER_SETTINGS;
}

export async function acpChatEnabled(userId: string): Promise<boolean> {
	return (await loadUserSettings(userId)).experimentalChat;
}
