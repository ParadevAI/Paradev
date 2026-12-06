import { expect, test } from "bun:test";
import type { AppRouter } from "@superset/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { PostHogProvider } from "posthog-js/react";
import type { ReactNode } from "react";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { useCloudWorkspaceRepositories } from "renderer/routes/_authenticated/_dashboard/hooks/useCloudWorkspaceRepositories";
import { CollectionsContext } from "renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider";
import { useCreateCloudWorkspace } from "./useCreateCloudWorkspace";

const ORGANIZATION_ID = "00000000-0000-4000-8000-000000000001";
const ENVIRONMENT_ID = "00000000-0000-4000-8000-000000000002";
const REPOSITORY = {
	id: "00000000-0000-4000-8000-000000000003",
	name: "paradev",
	fullName: "acme/paradev",
};

/** A cloud API whose list and repositories answers the test releases, each read when it was asked. */
function renderCreate() {
	const inserted: string[] = [];
	const reads: { path: string; release: () => void }[] = [];
	let answerCreate = () => {};
	const link: TRPCLink<AppRouter> =
		() =>
		({ op }) =>
			observable((observer) => {
				const send = (data: unknown) => {
					observer.next({ result: { type: "data", data } } as never);
					observer.complete();
				};
				const ids = [...inserted];
				if (op.path === "cloudWorkspace.list") {
					reads.push({
						path: op.path,
						release: () =>
							send(ids.map((id) => ({ id, organizationId: ORGANIZATION_ID }))),
					});
				} else if (op.path === "cloudWorkspace.repositories") {
					reads.push({
						path: op.path,
						release: () =>
							send(
								ids.map((cloudWorkspaceId) => ({
									cloudWorkspaceId,
									repositoryId: REPOSITORY.id,
									fullName: REPOSITORY.fullName,
									path: REPOSITORY.name,
									primary: true,
								})),
							),
					});
				} else if (op.path === "cloudWorkspace.create") {
					const { id } = op.input as { id: string };
					inserted.push(id);
					answerCreate = () => send({ id, skippedChats: [] });
				}
			});
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false, networkMode: "always" } },
	});
	queryClient.setQueryData(
		[
			["environment", "list"],
			{ input: { organizationId: ORGANIZATION_ID }, type: "query" },
		],
		[
			{
				id: ENVIRONMENT_ID,
				primaryRepositoryId: REPOSITORY.id,
				repositories: [REPOSITORY],
			},
		],
	);
	const posthog = {
		isFeatureEnabled: () => true,
		onFeatureFlags: () => () => {},
		featureFlags: { hasLoadedFlags: true },
	};
	const wrapper = ({ children }: { children: ReactNode }) => (
		<PostHogProvider client={posthog as never}>
			<CollectionsContext.Provider
				value={{ activeOrganizationId: ORGANIZATION_ID } as never}
			>
				<QueryClientProvider client={queryClient}>
					<cloudTrpc.Provider
						client={cloudTrpc.createClient({ links: [link] })}
						queryClient={queryClient}
					>
						{children}
					</cloudTrpc.Provider>
				</QueryClientProvider>
			</CollectionsContext.Provider>
		</PostHogProvider>
	);
	const { result } = renderHook(
		() => ({
			create: useCreateCloudWorkspace().create,
			list: useCloudWorkspaces().workspaces,
			repositories: useCloudWorkspaceRepositories({
				organizationId: ORGANIZATION_ID,
			}).primaryRepositoryById,
		}),
		{ wrapper },
	);
	const settle = () =>
		act(async () => {
			for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r));
		});
	const release = async (path: string) => {
		for (const read of reads.filter((candidate) => candidate.path === path)) {
			reads.splice(reads.indexOf(read), 1);
			read.release();
		}
		await settle();
	};
	const start = async () => {
		await act(async () => {
			void result.current.create({
				organizationId: ORGANIZATION_ID,
				environmentId: ENVIRONMENT_ID,
			});
		});
		await settle();
		return {
			id: inserted[0] as string,
			answer: async () => {
				answerCreate();
				await settle();
			},
		};
	};
	const relist = async () => {
		await act(async () => {
			void queryClient.invalidateQueries();
		});
		await release("cloudWorkspace.list");
	};
	const archive = () => {
		inserted.length = 0;
		return relist();
	};
	return { result, release, settle, start, relist, archive };
}

test("a create keeps its row when the list it settles on was read before the insert", async () => {
	const { result, release, settle, start, relist, archive } = renderCreate();
	await settle();
	const { id, answer } = await start();
	const listed = () => result.current.list?.some((row) => row.id === id);

	await answer();
	await release("cloudWorkspace.list");
	expect(listed()).toBe(true);

	await relist();
	expect(listed()).toBe(true);

	await archive();
	expect(listed()).toBe(false);
});

test("a create keeps its seeded repository through a repositories read from before the insert", async () => {
	const { result, release, settle, start } = renderCreate();
	await settle();
	const { id, answer } = await start();
	expect(result.current.repositories.get(id)).toBe(REPOSITORY.fullName);

	await release("cloudWorkspace.repositories");
	expect(result.current.repositories.get(id)).toBe(REPOSITORY.fullName);
	await answer();
});
