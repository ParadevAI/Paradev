import { NO_PROJECT_KEY } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";

/**
 * The project the composer shows now. It showed "No project" if the sheet
 * opened before the projects loaded, so the saved pick wins over `openedWith`.
 */
export function currentCloudProject({
	projectIds,
	saved,
	openedWith,
}: {
	projectIds: readonly (string | null)[];
	saved: string | undefined;
	openedWith: string | null;
}): string | null {
	const pick = projectIds.find((id) => (id ?? NO_PROJECT_KEY) === saved);
	return pick === undefined ? openedWith : pick;
}
