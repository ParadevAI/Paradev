import { afterEach, describe, expect, test } from "bun:test";
import type { AppRouter } from "@superset/trpc";
import { TRPCClientError, type TRPCLink } from "@trpc/client";
import type { ReactNode } from "react";
import type { CollectionsContextType } from "renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider";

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
const { CollectionsContext } = await import(
	"renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider"
);
const { useTaskLabelMutations } = await import("./useTaskLabelMutations");

const label = (name: string) => ({ id: `id-${name}`, name, color: null });

/** A server that applies a change only when the test lets its request through. */
function renderLabels(initial: string[] = []) {
	const saved = new Set(initial);
	const held: { path: string; finish: (error?: Error) => void }[] = [];
	const link: TRPCLink<AppRouter> =
		() =>
		({ op }) =>
			observable((observer) => {
				const reply = (data: unknown) => {
					observer.next({ result: { data } });
					observer.complete();
				};
				if (op.path === "taskRecord.labels") {
					reply([...saved].sort().map(label));
					return;
				}
				const input = op.input as { name?: string; labelId?: string };
				held.push({
					path: op.path,
					finish: (error) => {
						if (error) {
							observer.error(TRPCClientError.from(error));
							return;
						}
						if (input.name) saved.add(input.name);
						if (input.labelId) saved.delete(input.labelId.slice(3));
						reply(null);
					},
				});
			});
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const client = cloudTrpc.createClient({ links: [link] });
	const wrapper = ({ children }: { children: ReactNode }) => (
		<cloudTrpc.Provider client={client} queryClient={queryClient}>
			<QueryClientProvider client={queryClient}>
				<CollectionsContext.Provider
					value={{ activeOrganizationId: "org-1" } as CollectionsContextType}
				>
					{children}
				</CollectionsContext.Provider>
			</QueryClientProvider>
		</cloudTrpc.Provider>
	);
	const { result } = renderHook(
		() => ({
			labels: cloudTrpc.taskRecord.labels.useQuery({ taskId: "t-1" }).data,
			...useTaskLabelMutations("t-1"),
		}),
		{ wrapper },
	);
	const settle = () => act(() => new Promise((done) => setTimeout(done, 5)));
	return {
		held,
		saved,
		settle,
		shown: () => result.current.labels?.map(({ name }) => name),
		add: (name: string) =>
			act(async () => result.current.addLabel.mutate({ taskId: "t-1", name })),
		remove: (name: string) =>
			act(async () => result.current.removeLabel(`id-${name}`)),
		finish: async (path: string, error?: Error) => {
			const index = held.findIndex((request) => request.path === path);
			if (index === -1) return false;
			const [request] = held.splice(index, 1);
			await act(async () => request?.finish(error));
			await settle();
			return true;
		},
	};
}

describe("useTaskLabelMutations", () => {
	afterEach(cleanup);

	test("keeps both of two quick changes", async () => {
		const view = renderLabels();
		await waitFor(() => expect(view.shown()).toEqual([]));
		await view.add("bug");
		await view.add("web");
		expect(view.shown()).toEqual(["bug", "web"]);
		await view.finish("taskRecord.addLabel");
		await view.finish("taskRecord.addLabel");
		expect([...view.saved]).toEqual(["bug", "web"]);
		expect(view.shown()).toEqual(["bug", "web"]);
	});

	test("keeps the second change when the first one fails", async () => {
		const view = renderLabels();
		await waitFor(() => expect(view.shown()).toEqual([]));
		await view.add("bug");
		await view.add("web");
		await view.finish("taskRecord.addLabel", new Error("offline"));
		await view.finish("taskRecord.addLabel");
		expect([...view.saved]).toEqual(["web"]);
		expect(view.shown()).toEqual(["web"]);
	});

	test("ends with the last change when the first request is the slower one", async () => {
		const view = renderLabels(["bug"]);
		await waitFor(() => expect(view.shown()).toEqual(["bug"]));
		await view.remove("bug");
		await view.add("bug");
		await view.finish("taskRecord.addLabel");
		await view.finish("taskRecord.removeLabel");
		await view.finish("taskRecord.addLabel");
		expect([...view.saved]).toEqual(["bug"]);
		expect(view.shown()).toEqual(["bug"]);
	});
});
