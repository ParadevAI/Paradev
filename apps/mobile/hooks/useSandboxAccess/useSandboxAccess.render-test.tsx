import { afterAll, afterEach, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { CloudWorkspaceRow } from "../useCloudWorkspaces";

registerDom();
afterAll(unregisterDom);

const GATE = "http://gate.test";
const RELAY = "http://relay.test";
const grant = async () => ({
	url: GATE,
	token: "ticket",
	expiresAt: new Date(Date.now() + 60 * 60 * 1000),
});
mockNative({
	"@/lib/auth/client": { getJwt: async () => null },
	"@/lib/host/client": { getRelayUrl: () => RELAY },
	"@/lib/trpc/client": {
		apiClient: {
			cloudWorkspace: {
				access: { mutate: grant },
				gateOrigin: { query: async () => ({ origin: GATE }) },
			},
		},
	},
});
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { act, cleanup, renderHook, waitFor } = await import(
	"@testing-library/react"
);
const { hostServiceUrl } = await import("@/lib/host-service/client");
const { clearSandboxAccess, holdSandboxHost, setSandboxTicket } = await import(
	"@/lib/sandbox-access"
);
const { gateOriginQuery, useSandboxAccess } = await import(
	"./useSandboxAccess"
);

afterEach(cleanup);

test("a retried workspace is never asked through the relay, whose URL its screen would keep", async () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(gateOriginQuery.queryKey, { origin: GATE });
	holdSandboxHost("retried", GATE, Promise.resolve());
	setSandboxTicket(GATE, "from the failed create");
	clearSandboxAccess("retried");

	const askedAt: string[] = [];
	const row = (status: string) =>
		({ id: "retried", organizationId: "org", status }) as CloudWorkspaceRow;
	const { rerender, result, unmount } = renderHook(
		({ cloud }) => {
			const access = useSandboxAccess(cloud, { owner: true });
			if (access.target) askedAt.push(hostServiceUrl("org", cloud.id));
			return access;
		},
		{
			initialProps: { cloud: row("provisioning") },
			wrapper: ({ children }) => (
				<QueryClientProvider client={queryClient}>
					{children}
				</QueryClientProvider>
			),
		},
	);
	await act(async () => rerender({ cloud: row("awake") }));
	await waitFor(() => expect(result.current.isWaking).toBe(false));
	unmount();
	queryClient.clear();

	expect(new Set(askedAt)).toEqual(new Set([GATE]));
});
