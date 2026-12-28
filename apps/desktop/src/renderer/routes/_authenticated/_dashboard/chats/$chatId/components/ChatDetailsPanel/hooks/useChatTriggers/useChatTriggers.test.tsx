import { afterEach, describe, expect, test } from "bun:test";
import type { ApiMessage, SyncSignal } from "@superset/chats-sync";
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
const { useChatTriggers } = await import("./useChatTriggers");

function renderTriggers() {
	const asked: unknown[] = [];
	const server = { titles: ["Watch #support"] };
	const link: TRPCLink<AppRouter> =
		() =>
		({ op }) =>
			observable((observer) => {
				asked.push(op.input);
				observer.next({
					result: {
						data: {
							triggers: server.titles.map((title) => ({ id: title, title })),
							taskUpdates: [],
						},
					},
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
		({ now }: { now: Date }) =>
			useChatTriggers({ chatId: "g-trip", now, subscribe, reloadDelayMs: 1 }),
		{ wrapper, initialProps: { now: new Date(2026, 9, 10, 14, 30) } },
	);
	return {
		...hook,
		asked,
		server,
		listeners,
		titles: () => hook.result.current.data?.triggers.map(({ title }) => title),
		signal: (signal: SyncSignal) =>
			act(() => {
				for (const listener of listeners) listener(signal);
			}),
	};
}

const midnight = (day: number) => new Date(2026, 9, day).toISOString();

const eventMessage = (
	type: "message.created" | "message.updated",
	message: Partial<ApiMessage>,
): SyncSignal =>
	({
		type: "event",
		event: { type, message: { groupId: "g-trip", ...message } },
		at: 0,
	}) as SyncSignal;

const EVENT = {
	source: "slack",
	automationName: "Watch #support",
	title: "Refund?",
} as ApiMessage["event"];

const changed = (groupId: string): SyncSignal => ({
	type: "event",
	event: { type: "dev_automations.changed", groupId },
	at: 0,
});

describe("useChatTriggers", () => {
	afterEach(cleanup);

	test("loads the chat's list, then loads it once more for changes that come together", async () => {
		const view = renderTriggers();
		await waitFor(() => expect(view.titles()).toEqual(["Watch #support"]));
		expect(view.asked).toEqual([{ chatId: "g-trip", dayStart: midnight(10) }]);

		view.server.titles = ["Watch #support", "Morning summary"];
		view.signal(changed("g-other"));
		view.signal(changed("g-trip"));
		view.signal(changed("g-trip"));
		await waitFor(() =>
			expect(view.titles()).toEqual(["Watch #support", "Morning summary"]),
		);
		expect(view.asked).toHaveLength(2);
	});

	test("counts again when an event message comes in or gets its outcome, not for other messages", async () => {
		const view = renderTriggers();
		await waitFor(() => expect(view.titles()).toEqual(["Watch #support"]));
		view.signal(eventMessage("message.created", { text: "hi" }));
		view.signal(
			eventMessage("message.created", { groupId: "g-other", event: EVENT }),
		);
		await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
		expect(view.asked).toHaveLength(1);
		view.signal(eventMessage("message.created", { event: EVENT }));
		await waitFor(() => expect(view.asked).toHaveLength(2));
		view.signal(eventMessage("message.updated", { event: EVENT }));
		await waitFor(() => expect(view.asked).toHaveLength(3));
	});

	test("counts from the new midnight once the day turns", async () => {
		const view = renderTriggers();
		await waitFor(() => expect(view.asked).toHaveLength(1));
		view.rerender({ now: new Date(2026, 9, 10, 23, 59) });
		expect(view.asked).toHaveLength(1);
		view.rerender({ now: new Date(2026, 9, 11, 0, 1) });
		await waitFor(() =>
			expect(view.asked.at(-1)).toEqual({
				chatId: "g-trip",
				dayStart: midnight(11),
			}),
		);
	});

	test("loads it again after a reconnect, and stops listening when it closes", async () => {
		const view = renderTriggers();
		await waitFor(() => expect(view.titles()).toEqual(["Watch #support"]));
		view.server.titles = [];
		view.signal({ type: "bootstrapped", devs: [], requestedAt: 0 });
		await waitFor(() => expect(view.titles()).toEqual([]));
		view.unmount();
		expect(view.listeners.size).toBe(0);
	});
});
