import { useEffect } from "react";
import { useSession } from "@/lib/auth/client";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";

/** A branch picked in one organization's repository means nothing in another's. */
export function useForgetBaseBranch(): void {
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;
	const setBaseBranch = useNewSessionPreferencesStore(
		(state) => state.setBaseBranch,
	);
	useEffect(() => {
		if (!organizationId) return;
		return () => setBaseBranch(null);
	}, [organizationId, setBaseBranch]);
}
