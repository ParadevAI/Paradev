import { afterEach, describe, expect, test } from "bun:test";
import type { AppRouter } from "@superset/trpc";
import type { TRPCLink } from "@trpc/client";
import type { ReactNode } from "react";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { TRPCClientError } = await import("@trpc/client");
const { observable } = await import("@trpc/server/observable");
const { act, cleanup, renderHook, waitFor } = await import(
	"@testing-library/react"
);
const { cloudTrpc } = await import("renderer/lib/cloud-trpc");
const { CollectionsContext } = await import(
	"renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider"
);
type CollectionsContextType =
	import("renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider").CollectionsContextType;
const { useCloudWorkspaces } = await import("./useCloudWorkspaces");

const ORGANIZATION_ID = "00000000-0000-0000-0000-000000000001";
const ROW = {
	id: "00000000-0000-0000-0000-0000000000a1",
	organizationId: ORGANIZATION_ID,
	name: "Listed",
	status: "awake",
};

type ListAnswer = "refused" | (typeof ROW)[];

const refusal = () =>
	TRPCClientError.from({
		error: {
			message: "Cloud workspaces are not enabled",
			code: -32003,
			data: { code: "FORBIDDEN", httpStatus: 403 },
		},
	} as never);

function renderCloudWorkspaces(answers: ListAnswer[]) {
	const listLink: TRPCLink<AppRouter> = () => () =>
		observable((observer) => {
			const answer = answers.length > 1 ? answers.shift() : answers[0];
			if (answer === "refused" || answer === undefined) {
				observer.error(refusal());
				return;
			}
			observer.next({ result: { data: answer } });
			observer.complete();
		});
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const client = cloudTrpc.createClient({ links: [listLink] });
	const wrapper = ({ children }: { children: ReactNode }) => (
		<cloudTrpc.Provider client={client} queryClient={queryClient}>
			<QueryClientProvider client={queryClient}>
				<CollectionsContext.Provider
					value={
						{
							activeOrganizationId: ORGANIZATION_ID,
						} as CollectionsContextType
					}
				>
					{children}
				</CollectionsContext.Provider>
			</QueryClientProvider>
		</cloudTrpc.Provider>
	);
	return {
		queryClient,
		...renderHook(() => useCloudWorkspaces(), { wrapper }),
	};
}

afterEach(() => {
	cleanup();
});

describe("useCloudWorkspaces", () => {
	test("settles a refused list as empty", async () => {
		const { result } = renderCloudWorkspaces(["refused"]);
		await waitFor(() => expect(result.current.workspaces).toEqual([]));
		expect(result.current.isLoading).toBe(false);
		expect(result.current.isFresh).toBe(false);
	});

	test("reads an answered list", async () => {
		const { result } = renderCloudWorkspaces([[ROW]]);
		await waitFor(() =>
			expect(result.current.workspaces?.map((row) => row.id)).toEqual([ROW.id]),
		);
	});

	test("keeps the rows it has when a refetch fails", async () => {
		const { result, queryClient } = renderCloudWorkspaces([[ROW], "refused"]);
		await waitFor(() =>
			expect(result.current.workspaces?.map((row) => row.id)).toEqual([ROW.id]),
		);
		await act(() => queryClient.refetchQueries());
		await waitFor(() =>
			expect(queryClient.getQueryCache().getAll()[0]?.state.status).toBe(
				"error",
			),
		);
		expect(result.current.workspaces?.map((row) => row.id)).toEqual([ROW.id]);
	});
});
