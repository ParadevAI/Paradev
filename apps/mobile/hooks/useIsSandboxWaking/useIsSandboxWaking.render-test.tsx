import { afterAll, afterEach, expect, test } from "bun:test";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const server = {
	status: "asleep",
	wake: Promise.withResolvers<void>(),
	restart: Promise.withResolvers<void>(),
	resize: Promise.withResolvers<void>(),
};
const grant = async ({ wake }: { wake: boolean }) => {
	if (wake) await server.wake.promise;
	return {
		url: "http://gate.test",
		token: "ticket",
		expiresAt: new Date(Date.now() + 60 * 60 * 1000),
	};
};
mockNative({
	"@/lib/auth/client": {
		getJwt: async () => null,
		useSession: () => ({
			data: { user: { id: "maya" }, session: { activeOrganizationId: "org" } },
		}),
	},
	"@/lib/realtime": { useRealtimeConnected: () => true },
	"@/lib/trpc/client": {
		apiClient: {
			cloudWorkspace: {
				access: { mutate: grant },
				gateOrigin: { query: async () => ({ origin: "http://gate.test" }) },
				list: {
					query: async () => [
						{ id: "box", organizationId: "org", status: server.status },
					],
				},
				restart: { mutate: () => server.restart.promise },
				setMachineSize: {
					mutate: async () => {
						const running = server.status === "awake";
						if (running) await server.resize.promise;
						return { running, restarted: running };
					},
				},
			},
		},
	},
});
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { act, cleanup, render } = await import("@testing-library/react");
const { useCloudWorkspaces } = await import("@/hooks/useCloudWorkspaces");
const { useCloudWorkspaceActions } = await import(
	"@/hooks/useCloudWorkspaceActions"
);
const { useSandboxAccess } = await import("@/hooks/useSandboxAccess");
const { cloudGlyphState } = await import(
	"@/screens/(authenticated)/(home)/home/components/CloudWorkspaceRow/components/CloudStateGlyph/utils/cloudGlyphState"
);
const { useIsSandboxWaking } = await import("./useIsSandboxWaking");

afterEach(cleanup);

test("a woken, restarted or resized workspace pulses on Home until its row says awake", async () => {
	const queryClient = new QueryClient();
	const shown: (string | null)[] = [];
	let last: string | null = null;
	let actions = {} as ReturnType<typeof useCloudWorkspaceActions>;

	function HomeRow({ row }: { row: CloudWorkspaceRow }) {
		const state = cloudGlyphState(row.status, useIsSandboxWaking(row.id));
		if (last !== state) shown.push(state);
		last = state;
		return null;
	}
	function OpenWorkspace({ row }: { row: CloudWorkspaceRow }) {
		useSandboxAccess(row, { owner: true });
		return null;
	}
	function App({ open }: { open: boolean }) {
		actions = useCloudWorkspaceActions();
		const [row] = useCloudWorkspaces().workspaces;
		return row ? (
			<>
				<HomeRow row={row} />
				{open ? <OpenWorkspace row={row} /> : null}
			</>
		) : null;
	}
	const app = (open: boolean) => (
		<QueryClientProvider client={queryClient}>
			<App open={open} />
		</QueryClientProvider>
	);
	const settle = () => act(() => Bun.sleep(5));
	const nudge = async (status: string) => {
		server.status = status;
		void queryClient.invalidateQueries({
			queryKey: ["cloud", "cloudWorkspace"],
		});
		await settle();
	};

	const view = render(app(false));
	await settle();
	view.rerender(app(true));
	await settle();
	view.rerender(app(false));
	server.wake.resolve();
	await settle();
	await nudge("awake");
	await nudge("asleep");
	const wakeStates = shown.splice(0);

	await nudge("awake");
	const restarted = actions.restart("box");
	await nudge("asleep");
	server.status = "awake";
	server.restart.resolve();
	await restarted;
	await settle();
	await nudge("asleep");
	const restartStates = shown.splice(0);

	await nudge("awake");
	const resized = actions.resize("box", "medium", { asleep: false });
	await nudge("asleep");
	server.status = "awake";
	server.resize.resolve();
	await resized;
	await settle();
	await nudge("asleep");
	const resizeStates = shown.splice(0);

	const resizedAsleep = actions.resize("box", "large", { asleep: true });
	await settle();
	await resizedAsleep;
	await settle();
	const asleepResizeStates = shown.splice(0);
	view.unmount();
	queryClient.clear();

	expect({
		wakeStates,
		restartStates,
		resizeStates,
		asleepResizeStates,
	}).toEqual({
		wakeStates: ["asleep", "waking", "awake", "asleep"],
		restartStates: ["awake", "waking", "awake", "asleep"],
		resizeStates: ["awake", "waking", "awake", "asleep"],
		asleepResizeStates: [],
	});
});
