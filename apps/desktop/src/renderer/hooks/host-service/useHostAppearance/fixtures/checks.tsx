import { afterEach, expect, it, mock } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

let resolveSave!: (value: { icon: "server"; color: string }) => void;
let requestedUrl = "";
mock.module("renderer/hooks/host-service/useHostTargetUrl", () => ({
	useHostUrl: (hostId: string) => `http://${hostId}`,
}));
mock.module("renderer/lib/host-service-client", () => ({
	getHostServiceClientByUrl: (url: string) => ({
		settings: {
			hostAppearance: {
				set: {
					mutate: () => {
						requestedUrl = url;
						return new Promise((resolve) => {
							resolveSave = resolve;
						});
					},
				},
			},
		},
	}),
}));
const { useSetHostAppearance } = await import("../useHostAppearance");

afterEach(() => {
	cleanup();
	mock.restore();
});

it("keeps a save on its original host and ignores a stale in-flight read", async () => {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	const aKey = ["host-appearance", "http://host-a"];
	const bKey = ["host-appearance", "http://host-b"];
	const oldValue = { icon: "monitor", color: "#a1a1aa" };
	const saved = { icon: "server" as const, color: "#38bdf8" };
	client.setQueryData(aKey, oldValue);
	client.setQueryData(bKey, oldValue);
	let resolveRead!: (value: typeof oldValue) => void;
	const staleRead = client
		.fetchQuery({
			queryKey: aKey,
			queryFn: () =>
				new Promise((resolve) => {
					resolveRead = resolve;
				}),
		})
		.catch(() => {});
	const hook = renderHook(({ hostId }) => useSetHostAppearance(hostId), {
		initialProps: { hostId: "host-a" },
		wrapper,
	});
	act(() => hook.result.current.mutate(saved));
	await waitFor(() => expect(requestedUrl).toBe("http://host-a"));
	hook.rerender({ hostId: "host-b" });
	await act(async () => {
		resolveSave(saved);
	});
	await waitFor(() => expect(client.getQueryData(aKey)).toEqual(saved));
	resolveRead(oldValue);
	await staleRead;
	expect(client.getQueryData(aKey)).toEqual(saved);
	expect(client.getQueryData(bKey)).toEqual(oldValue);
	client.clear();
});
