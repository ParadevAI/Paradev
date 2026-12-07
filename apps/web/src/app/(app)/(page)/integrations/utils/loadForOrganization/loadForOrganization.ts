type Reads = Record<string, Promise<unknown>>;

/**
 * Starts the page's reads for the session's active organization in the same
 * tick as `myOrganization`, so tRPC sends them in one batch. Reads started for
 * another organization are dropped and run again for the right one.
 */
export async function loadForOrganization<
	Organization extends { id: string },
	R extends Reads,
>({
	activeOrganizationId,
	myOrganization,
	read,
}: {
	activeOrganizationId: string | null | undefined;
	myOrganization: () => Promise<Organization | null>;
	read: (organizationId: string) => R;
}): Promise<{ organization: Organization; reads: R } | null> {
	const organizationPromise = myOrganization();
	const early = activeOrganizationId ? read(activeOrganizationId) : null;
	if (early) {
		for (const promise of Object.values(early)) promise.catch(() => {});
	}

	const organization = await organizationPromise;
	if (!organization) return null;
	return {
		organization,
		reads:
			early && organization.id === activeOrganizationId
				? early
				: read(organization.id),
	};
}
