import type { WorkspaceEnvironment } from "renderer/routes/_authenticated/_dashboard/hooks/useWorkspaceEnvironment";

export type SetupNotice = "offer" | "running" | null;

export interface SetupChat {
	targetEnvironmentId: string | null;
	turnRunning: boolean;
	waitsForUser: boolean;
}

/** Shown until the environment has a build ("image" means it never had one). */
export function setupNotice(
	environment: Pick<
		WorkspaceEnvironment,
		"id" | "sourceKind" | "createdByUserId"
	> | null,
	userId: string | null | undefined,
	chat?: SetupChat,
): SetupNotice {
	if (environment?.sourceKind !== "image") return null;
	if (chat?.turnRunning && chat.targetEnvironmentId === environment.id) {
		return chat.waitsForUser ? null : "running";
	}
	return userId && environment.createdByUserId === userId ? "offer" : null;
}
