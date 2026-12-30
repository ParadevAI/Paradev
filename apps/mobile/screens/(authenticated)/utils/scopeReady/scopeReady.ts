interface ScopeReadyInput {
	filtersHydrated: boolean;
	organizationsLoading: boolean;
	hasActiveOrganization: boolean;
	/** The list of hosts has not answered. */
	hostsPending: boolean;
	presencePending: boolean;
	/** Cloud alone is the scope. */
	cloudOnly: boolean;
	/** Cloud is one of the places in a wider scope. */
	cloudIncluded: boolean;
	/** The Cloud list in view answered or failed. */
	cloudReady: boolean;
	/** Every host in scope answered, failed or is offline. */
	hostsReady: boolean;
}

/**
 * Whether the scope's list is an answer: an offline host and a host with no
 * workspaces both settle. With no active organization the hosts query is
 * disabled and stays pending forever, which is an answer of its own.
 */
export function scopeReady({
	filtersHydrated,
	organizationsLoading,
	hasActiveOrganization,
	hostsPending,
	presencePending,
	cloudOnly,
	cloudIncluded,
	cloudReady,
	hostsReady,
}: ScopeReadyInput): boolean {
	if (!filtersHydrated || organizationsLoading) return false;
	if (hasActiveOrganization && hostsPending) return false;
	if (cloudOnly) return cloudReady;
	return !presencePending && hostsReady && (!cloudIncluded || cloudReady);
}
