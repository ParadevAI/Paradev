/**
 * Runs the consent page's three reads at once. Without a session the other
 * two are dropped, so an unauthorized organization list never throws.
 */
export async function loadConsent<Session, Organization, Client>({
	getSession,
	listOrganizations,
	findClient,
}: {
	getSession: () => Promise<Session | null>;
	listOrganizations: () => PromiseLike<Organization[]>;
	findClient: () => PromiseLike<Client | undefined>;
}): Promise<{
	session: Session;
	organizations: Organization[];
	client: Client | undefined;
} | null> {
	// A Drizzle query runs again on each `then`, so adopt it once.
	const organizations = Promise.resolve(listOrganizations());
	const client = Promise.resolve(findClient());
	organizations.catch(() => {});
	client.catch(() => {});

	const session = await getSession();
	if (!session) return null;
	return {
		session,
		organizations: await organizations,
		client: await client,
	};
}
