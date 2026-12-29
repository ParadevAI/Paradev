import { afterEach, expect, test } from "bun:test";
import type { AppRouter } from "@superset/trpc";
import type { TRPCLink } from "@trpc/client";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { QueryClient } = await import("@tanstack/react-query");
const {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} = await import("@tanstack/react-router");
const { TRPCClientError } = await import("@trpc/client");
const { observable } = await import("@trpc/server/observable");
const { act, cleanup, fireEvent, render, screen, waitFor } = await import(
	"@testing-library/react"
);
const { cloudTrpc } = await import("renderer/lib/cloud-trpc");
const { AddPluginSourceDialog } = await import("./AddPluginSourceDialog");

afterEach(cleanup);

test("Enter sends one add request at a time and works again after a failure", async () => {
	const failAdd: Array<() => void> = [];
	const link: TRPCLink<AppRouter> = () => (call) =>
		observable((observer) => {
			if (call.op.path !== "plugins.organization.sources.add") return;
			failAdd.push(() => observer.error(new TRPCClientError("offline")));
		});
	render(
		<cloudTrpc.Provider
			client={cloudTrpc.createClient({ links: [link] })}
			queryClient={new QueryClient()}
		>
			<RouterContextProvider
				router={createRouter({
					routeTree: createRootRoute(),
					history: createMemoryHistory(),
				})}
			>
				<AddPluginSourceDialog open onOpenChange={() => {}} />
			</RouterContextProvider>
		</cloudTrpc.Provider>,
	);
	fireEvent.change(screen.getByLabelText("Repository"), {
		target: { value: "owner/name" },
	});
	const path = screen.getByLabelText("Path (optional)");

	await act(async () => {
		fireEvent.keyDown(path, { key: "Enter" });
		fireEvent.keyDown(path, { key: "Enter" });
	});
	await screen.findByText("Adding...");
	fireEvent.keyDown(path, { key: "Enter" });
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
	expect(failAdd).toHaveLength(1);

	await act(async () => failAdd[0]?.());
	await screen.findByRole("button", { name: "Add repository" });
	fireEvent.keyDown(path, { key: "Enter" });
	await waitFor(() => expect(failAdd).toHaveLength(2));
});
