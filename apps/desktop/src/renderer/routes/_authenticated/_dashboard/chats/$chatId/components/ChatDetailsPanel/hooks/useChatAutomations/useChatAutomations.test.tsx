import { afterEach, describe, expect, test } from "bun:test";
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
const { useChatAutomations } = await import("./useChatAutomations");

function renderAutomations() {
	const asked: unknown[] = [];
	const server = { names: ["Watch #support"] };
	const link: TRPCLink<AppRouter> =
		() =>
		({ op }) =>
			observable((observer) => {
				asked.push(op.input);
				observer.next({
					result: { data: server.names.map((name) => ({ id: name, name })) },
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
	const wrapper = ({ children }: { children: ReactNode }) => (
		<cloudTrpc.Provider client={client} queryClient={queryClient}>
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		</cloudTrpc.Provider>
	);
	const hook = renderHook(
		() => useChatAutomations({ chatId: "g-trip", subscribe, reloadDelayMs: 1 }),
		{ wrapper },
	);
	return {
		...hook,
		asked,
		server,
		listeners,
		names: () => hook.result.current.data?.map(({ name }) => name),
		signal: (signal: SyncSignal) =>
			act(() => {
				for (const listener of listeners) listener(signal);
			}),
	};
}

const changed = (groupId: string): SyncSignal => ({
	type: "event",
	event: { type: "dev_automations.changed", groupId },
	at: 0,
});

describe("useChatAutomations", () => {
	afterEach(cleanup);

	test("loads the chat's list, then loads it once more for changes that come together", async () => {
		const view = renderAutomations();
		await waitFor(() => expect(view.names()).toEqual(["Watch #support"]));
		expect(view.asked).toEqual([{ chatId: "g-trip" }]);

		view.server.names = ["Watch #support", "Morning summary"];
		view.signal(changed("g-other"));
		view.signal(changed("g-trip"));
		view.signal(changed("g-trip"));
		await waitFor(() =>
			expect(view.names()).toEqual(["Watch #support", "Morning summary"]),
		);
		expect(view.asked).toHaveLength(2);
	});

	test("loads it again after a reconnect, and stops listening when it closes", async () => {
		const view = renderAutomations();
		await waitFor(() => expect(view.names()).toEqual(["Watch #support"]));
		view.server.names = [];
		view.signal({ type: "bootstrapped", devs: [], requestedAt: 0 });
		await waitFor(() => expect(view.names()).toEqual([]));
		view.unmount();
		expect(view.listeners.size).toBe(0);
	});
});
