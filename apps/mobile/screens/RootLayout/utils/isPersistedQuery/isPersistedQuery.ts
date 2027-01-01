// What Home's first paint and a launch wait on, kept so a returning launch opens on rows.
// Full prefixes, not just queryKey[0]: ["cloud", "sandbox-access"] is a
// credential and must not reach disk. Decoration and terminal lists are live.
export const PERSISTED_QUERY_PREFIXES = [
	["cloud", "user", "myOrganizations"],
	["cloud", "host", "roster"],
	["cloud", "cloudWorkspace", "list"],
	["cloud", "cloudWorkspace", "gateOrigin"],
	["cloud", "cloudWorkspace", "repositories"],
	["host-service", "workspaces", "list"],
	["host-service", "projects", "list"],
	["host-agent-configs", "summary"],
	["cloud", "userSettings", "get"],
	["cloud", "chatHistory", "ofWorkspace"],
] as const;

export function isPersistedQuery(queryKey: readonly unknown[]): boolean {
	return PERSISTED_QUERY_PREFIXES.some((prefix) =>
		prefix.every((segment, index) => queryKey[index] === segment),
	);
}
