import type { RouterOutputs } from "@superset/trpc";

export type CloudWorkspaceRow = Omit<
	RouterOutputs["cloudWorkspace"]["list"][number],
	| "provider"
	| "providerSandboxId"
	| "bootAgentCredentialDigest"
	| "usageStopAt"
	| "sandboxExpiresAt"
	| "sandboxSessionId"
	| "workspaceDrive"
	| "version"
>;
