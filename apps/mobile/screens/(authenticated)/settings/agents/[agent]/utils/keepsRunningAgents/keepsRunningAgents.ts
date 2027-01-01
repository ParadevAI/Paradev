import type { AgentCredential } from "@/screens/(authenticated)/hooks/useAgentCredentials";

type SignInKind = Pick<
	AgentCredential,
	"accountLabel" | "baseUrl" | "kind" | "provider"
>;

/**
 * Whether agents that already run in a cloud workspace take the new sign-in
 * without a restart: the API swaps the value in place only when its kind stays
 * the same (`agentSignInKinds` in packages/trpc).
 */
export function keepsRunningAgents(
	before: SignInKind,
	after: SignInKind,
): boolean {
	return (
		before.kind === after.kind &&
		before.provider === after.provider &&
		before.baseUrl === after.baseUrl &&
		before.accountLabel === after.accountLabel
	);
}
