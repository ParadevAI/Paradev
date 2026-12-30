import { afterEach, expect, test } from "bun:test";
import type { AppRouter } from "@superset/trpc";
import type { TRPCLink } from "@trpc/client";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { QueryClient } = await import("@tanstack/react-query");
const { observable } = await import("@trpc/server/observable");
const { act, cleanup, fireEvent, render, screen, waitFor } = await import(
	"@testing-library/react"
);
const { cloudTrpc } = await import("renderer/lib/cloud-trpc");
const { ApiKeysSettings } = await import("./ApiKeysSettings");

const originalFetch = globalThis.fetch;

afterEach(() => {
	cleanup();
	globalThis.fetch = originalFetch;
});

function renderSettings() {
	const link: TRPCLink<AppRouter> = () => (call) =>
		observable((observer) => {
			if (call.op.path === "apiKey.list") {
				observer.next({ result: { data: [] } });
				observer.complete();
			}
		});
	return render(
		<cloudTrpc.Provider
			client={cloudTrpc.createClient({ links: [link] })}
			queryClient={
				new QueryClient({ defaultOptions: { queries: { retry: false } } })
			}
		>
			<ApiKeysSettings />
		</cloudTrpc.Provider>,
	);
}

function requestUrl(input: Parameters<typeof fetch>[0]) {
	if (typeof input === "string") return input;
	if (input instanceof URL) return input.href;
	return input.url;
}

function createProcedureCount(url: string) {
	const procedures = new URL(url).pathname.split("/").pop() ?? "";
	return procedures.split(",").filter((name) => name === "apiKey.create")
		.length;
}

async function flushPendingRequests() {
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
}

test("a second Enter while a key is generating does not create another key", async () => {
	let createCalls = 0;
	const pendingCreates: Array<(value: Response) => void> = [];
	globalThis.fetch = Object.assign(
		async (input: Parameters<typeof fetch>[0]) => {
			const url = requestUrl(input);
			const creates = createProcedureCount(url);
			if (creates > 0) {
				createCalls += creates;
				return new Promise<Response>((resolve) => {
					pendingCreates.push(resolve);
				});
			}
			throw new Error(`unexpected fetch ${url}`);
		},
		{ preconnect: originalFetch.preconnect },
	);

	renderSettings();
	fireEvent.click(await screen.findByRole("button", { name: "Generate key" }));
	const input = await screen.findByLabelText("Key name");
	fireEvent.change(input, { target: { value: "enter-dup-test" } });
	fireEvent.keyDown(input, { key: "Enter" });
	await waitFor(() => expect(createCalls).toBe(1));
	fireEvent.keyDown(screen.getByLabelText("Key name"), { key: "Enter" });
	await flushPendingRequests();
	expect(createCalls).toBe(1);

	for (const resolve of pendingCreates) {
		resolve(
			Response.json([{ result: { data: { json: { key: "sk_test_once" } } } }]),
		);
	}
	expect(await screen.findByDisplayValue("sk_test_once")).toBeTruthy();
});
