import { useEffect } from "react";
import { setCloudOrganizationId } from "renderer/lib/cloudRequestContext";

export function useCloudOrganizationHeader(organizationId: string | null) {
	// Set during render, not in an effect: children send their first queries
	// while this render commits, and they must go out on this window's org.
	setCloudOrganizationId(organizationId);

	// StrictMode runs the unmount cleanup below without a new render.
	useEffect(() => {
		setCloudOrganizationId(organizationId);
	}, [organizationId]);

	useEffect(() => () => setCloudOrganizationId(null), []);
}
