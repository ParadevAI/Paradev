const NAVIGATION_FRESH_MS = 5_000;

export const navigationQueryOptions = {
	staleTime: (query: { state: { status: string } }) =>
		query.state.status === "success" ? NAVIGATION_FRESH_MS : 0,
	refetchOnWindowFocus: "always",
	refetchOnReconnect: "always",
} as const;
