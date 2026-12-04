import { afterEach, describe, expect, test } from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, render } = await import("@testing-library/react");
const {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} = await import("@tanstack/react-router");
const { memo } = await import("react");
const { useMatchRoute } = await import("./useMatchRoute");

afterEach(cleanup);

function setup() {
	const seen: (string | null)[] = [];
	const ActiveWorkspace = memo(function ActiveWorkspace() {
		const matchRoute = useMatchRoute() as (opts: {
			to: string;
		}) => false | { workspaceId: string };
		const match = matchRoute({ to: "/workspace/$workspaceId" });
		seen.push(match ? match.workspaceId : null);
		return null;
	});
	const rootRoute = createRootRoute({
		component: () => (
			<>
				<ActiveWorkspace />
				<Outlet />
			</>
		),
	});
	const workspaceRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/workspace/$workspaceId",
		loader: () => new Promise((resolve) => setTimeout(resolve, 1)),
		component: () => null,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([workspaceRoute]),
		history: createMemoryHistory({ initialEntries: ["/workspace/a"] }),
	});
	return { router, seen };
}

describe("useMatchRoute", () => {
	test("re-renders its caller once per navigation, with the new match", async () => {
		const { router, seen } = setup();
		await act(async () => {
			await router.load();
			render(<RouterProvider router={router} />);
		});
		expect(seen.at(-1)).toBe("a");

		for (const id of ["b", "a", "b"]) {
			const before = seen.length;
			await act(async () => {
				await router.navigate({
					to: "/workspace/$workspaceId",
					params: { workspaceId: id },
				});
			});
			expect(seen.slice(before)).toEqual([id]);
		}
	});

	test("does not accept `pending`, which it does not track", () => {
		const matchPending = (matchRoute: ReturnType<typeof useMatchRoute>) =>
			// @ts-expect-error
			matchRoute({ to: "/", pending: true });
		expect(matchPending).toBeFunction();
	});
});
