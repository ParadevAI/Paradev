import { afterEach, expect, test } from "bun:test";
import type { ReactNode } from "react";

const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useRestartRunningAgents } = await import("./useRestartRunningAgents");

afterEach(cleanup);

const queryClient = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
	<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

test("the offer asks about the agents that it counted", () => {
	const hook = renderHook(() => useRestartRunningAgents(null), { wrapper });

	const offered = hook.result.current.offer(["claude"], 2);
	act(() => offered.action?.onClick());

	expect(hook.result.current.dialog.props.count).toBe(2);
});

test("no offer is made after the page with its dialog is gone", () => {
	const hook = renderHook(() => useRestartRunningAgents(null), { wrapper });
	const { offer } = hook.result.current;
	expect(offer(["claude"], 2).action).toBeDefined();

	hook.unmount();

	expect(offer(["claude"], 2)).toEqual({});
});
