import {
	AGENT_ROUTER_URL,
	ORGANIZATION_HEADER,
} from "@superset/shared/constants";

const TIMEOUT_MS = 5_000;

interface RouterAccountRow {
	status: string;
	createdAt: string;
}

/**
 * When the caller first added an agent account to Paradev's router, where the
 * desktop saves agent accounts. Null when they have none or the router cannot
 * be asked.
 */
export async function firstRouterAccountAt(
	headers: Headers,
	organizationId: string,
	fetchImpl: typeof fetch = fetch,
): Promise<Date | null> {
	const authorization = headers.get("authorization");
	if (!authorization) return null;
	try {
		const response = await fetchImpl(`${AGENT_ROUTER_URL}/v1/accounts`, {
			headers: {
				authorization,
				[ORGANIZATION_HEADER]: organizationId,
			},
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok) return null;
		const { accounts } = (await response.json()) as {
			accounts?: RouterAccountRow[];
		};
		const times = (accounts ?? [])
			.filter((account) => account.status !== "revoked")
			.map((account) => new Date(account.createdAt).getTime())
			.filter((time) => !Number.isNaN(time));
		return times.length > 0 ? new Date(Math.min(...times)) : null;
	} catch (error) {
		console.warn("[onboarding] could not read router accounts", error);
		return null;
	}
}
