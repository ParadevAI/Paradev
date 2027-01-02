import { useMemo } from "react";
import { useSession } from "@/lib/auth/client";
import { draftKeysFor } from "@/screens/(authenticated)/stores/composerDraftsStore";

/** The draft keys of the signed-in account in its active organization. */
export function useDraftKeys() {
	const { data: session } = useSession();
	const userId = session?.user.id ?? null;
	const organizationId = session?.session?.activeOrganizationId ?? null;
	return useMemo(
		() => draftKeysFor(userId, organizationId),
		[userId, organizationId],
	);
}
