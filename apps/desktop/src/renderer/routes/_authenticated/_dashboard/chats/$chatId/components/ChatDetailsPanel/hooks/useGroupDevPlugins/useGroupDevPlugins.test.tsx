import { afterEach, expect, test } from "bun:test";
import type { SyncSignal } from "@superset/chats-sync";
import type { AppRouter } from "@superset/trpc";
import type { TRPCLink } from "@trpc/client";
import type { ReactNode } from "react";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { observable } = await import("@trpc/server/observable");
const { act, cleanup, renderHook, waitFor } = await import(
	"@testing-library/react"
);
const { cloudTrpc } = await import("renderer/lib/cloud-trpc");
const { useGroupDevPlugins } = await import("./useGroupDevPlugins");

afterEach(cleanup);

function renderPlugins(isGroup: boolean) {
	const asked: unknown[] = [];
	const server = { apps: ["linear"] };
	const link: TRPCLink<AppRouter> =
		() =>
		({ op }) =>
			observable((observer) => {
				asked.push(op.input);
				observer.next({
					result: { data: server.apps.map((app) => ({ app })) },
				});
				observer.complete();
			});
	const listeners = new Set<(signal: SyncSignal) => void>();
	const subscribe = (listener: (signal: SyncSignal) => void) => {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	};
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const client = cloudTrpc.createClient({ links: [link] });
	const hook = renderHook(
		() => useGroupDevPlugins({ chatId: "g-trip", isGroup, subscribe }),
		{
			wrapper: ({ children }: { children: ReactNode }) => (
				<cloudTrpc.Provider client={client} queryClient={queryClient}>
					<QueryClientProvider client={queryClient}>
						{children}
					</QueryClientProvider>
				</cloudTrpc.Provider>
			),
		},
	);
	return {
		asked,
		server,
		listeners,
		apps: () => hook.result.current.data?.map(({ app }) => app),
		signal: (groupId: string) =>
			act(() => {
				for (const listener of listeners)
					listener({
						type: "event",
						event: { type: "dev_plugins.changed", groupId },
						at: 0,
					});
			}),
	};
}

test("the list follows what members turn on and off in this group", async () => {
	const view = renderPlugins(true);
	await waitFor(() => expect(view.apps()).toEqual(["linear"]));
	view.server.apps = [];
	view.signal("g-other");
	expect(view.asked).toHaveLength(1);
	view.signal("g-trip");
	await waitFor(() => expect(view.apps()).toEqual([]));
	expect(view.asked).toEqual([{ groupId: "g-trip" }, { groupId: "g-trip" }]);
});

test("a 1:1 asks for nothing", () => {
	const view = renderPlugins(false);
	expect(view.asked).toEqual([]);
	expect(view.listeners.size).toBe(0);
});
