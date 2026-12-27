interface SessionState {
	isRefetching: boolean;
	data: { session: { activeOrganizationId?: string | null } } | null;
	refetch: (options: {
		query: { disableCookieCache: boolean };
	}) => Promise<void>;
}

export async function refreshOrganization(
	session: {
		get: () => SessionState;
		listen: (listener: (state: SessionState) => void) => () => void;
	},
	organizationId: string,
) {
	await session.get().refetch({ query: { disableCookieCache: true } });
	// A cookie change or paywall poll can supersede the fetch and resolve it early.
	if (session.get().isRefetching) {
		await new Promise<void>((resolve) => {
			const unsubscribe = session.listen((state) => {
				if (state.isRefetching) return;
				unsubscribe();
				resolve();
			});
		});
	}
	return session.get().data?.session.activeOrganizationId === organizationId;
}
