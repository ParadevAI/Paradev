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
	// A page can redirect before it awaits every read, so none may reject unhandled.
	const startReads = (organizationId: string) => {
		const reads = read(organizationId);
		for (const promise of Object.values(reads)) promise.catch(() => {});
		return reads;
	};

	const organizationPromise = myOrganization();
	const early = activeOrganizationId ? startReads(activeOrganizationId) : null;

	const organization = await organizationPromise;
	if (!organization) return null;
	return {
		organization,
		reads:
			early && organization.id === activeOrganizationId
				? early
				: startReads(organization.id),
	};
}
