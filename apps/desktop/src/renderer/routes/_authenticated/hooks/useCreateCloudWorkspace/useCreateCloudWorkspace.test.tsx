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
import { hasOrAwaitsHostServiceSecret } from "renderer/lib/host-service-auth";
import { useCloudWorkspaceRepositories } from "renderer/routes/_authenticated/_dashboard/hooks/useCloudWorkspaceRepositories";
import { CollectionsContext } from "renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider";
import { cloudHostUrl } from "renderer/routes/_authenticated/utils/sandboxAccess";
import { useCreateCloudWorkspace } from "./useCreateCloudWorkspace";

const ORGANIZATION_ID = "00000000-0000-4000-8000-000000000001";
const ENVIRONMENT_ID = "00000000-0000-4000-8000-000000000002";
const GATE_ORIGIN = "https://gate.test";
const REPOSITORY = {
	id: "00000000-0000-4000-8000-000000000003",
	name: "paradev",
	fullName: "acme/paradev",
};

/**
 * A cloud API whose reads answer only when the test releases them, each with
 * the rows the server had when it was asked. The create inserts its row when
 * the test says so.
 */
function renderCreate() {
	const rows: string[] = [];
	let createdId = "";
	const reads: { path: string; answer: () => void }[] = [];
	let answerCreate = () => {};
	const link: TRPCLink<AppRouter> =
		() =>
		({ op }) =>
			observable((observer) => {
				const send = (data: unknown) => {
					observer.next({ result: { type: "data", data } } as never);
					observer.complete();
				};
				const ids = [...rows];
				if (op.path === "cloudWorkspace.list") {
					reads.push({
						path: op.path,
						answer: () =>
							send(ids.map((id) => ({ id, organizationId: ORGANIZATION_ID }))),
					});
				} else if (op.path === "cloudWorkspace.repositories") {
					reads.push({
						path: op.path,
						answer: () =>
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
				} else if (op.path === "cloudWorkspace.gateOrigin") {
					send({ origin: GATE_ORIGIN });
				} else if (op.path === "cloudWorkspace.create") {
					createdId = (op.input as { id: string }).id;
					answerCreate = () => send({ id: createdId, skippedChats: [] });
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
	queryClient.setQueryData([["billing", "activePlan"], { type: "query" }], {
		organizationId: ORGANIZATION_ID,
		planTier: "team",
		cloudWorkspaces: true,
	});
	const posthog = {
		isFeatureEnabled: () => true,
		onFeatureFlags: () => () => {},
		featureFlags: { hasLoadedFlags: true },
	};
	const trpcClient = cloudTrpc.createClient({ links: [link] });
	const wrapper = ({ children }: { children: ReactNode }) => (
		<PostHogProvider client={posthog as never}>
			<CollectionsContext.Provider
				value={{ activeOrganizationId: ORGANIZATION_ID } as never}
			>
				<QueryClientProvider client={queryClient}>
					<cloudTrpc.Provider client={trpcClient} queryClient={queryClient}>
						{children}
					</cloudTrpc.Provider>
				</QueryClientProvider>
			</CollectionsContext.Provider>
		</PostHogProvider>
	);
	const creator = renderHook(() => useCreateCloudWorkspace().create, {
		wrapper,
	});
	const mountViewer = () =>
		renderHook(
			() => ({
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
	const answer = async (path: string) => {
		for (const read of reads.filter((candidate) => candidate.path === path)) {
			reads.splice(reads.indexOf(read), 1);
			read.answer();
		}
		await settle();
	};
	const refetch = async (path: string) => {
		await act(async () => {
			void queryClient.invalidateQueries({ queryKey: [path.split(".")] });
		});
		await answer(path);
	};
	return {
		mountViewer,
		answer,
		refetch,
		settle,
		pendingReads: (path: string) =>
			reads.filter((read) => read.path === path).length,
		start: async () => {
			await act(async () => {
				void creator.result.current({
					organizationId: ORGANIZATION_ID,
					environmentId: ENVIRONMENT_ID,
				});
			});
			await settle();
			return createdId;
		},
		insert: () => rows.push(createdId),
		archive: () => rows.splice(0),
		answerCreate: async () => {
			answerCreate();
			await settle();
		},
	};
}

test("a create keeps its row when its list invalidate finds no active observer", async () => {
	const api = renderCreate();
	let viewer = api.mountViewer();
	await api.answer("cloudWorkspace.list");
	const id = await api.start();
	api.insert();
	viewer.unmount();

	await api.answerCreate();
	expect(api.pendingReads("cloudWorkspace.list")).toBe(0);

	viewer = api.mountViewer();
	const listed = () => viewer.result.current.list?.some((row) => row.id === id);
	expect(listed()).toBe(true);
	await api.answer("cloudWorkspace.list");
	expect(listed()).toBe(true);

	api.archive();
	await api.refetch("cloudWorkspace.list");
	expect(listed()).toBe(false);
});

test("a create keeps its repository through a repositories read from before the insert", async () => {
	const api = renderCreate();
	const viewer = api.mountViewer();
	await api.answer("cloudWorkspace.list");
	await api.answer("cloudWorkspace.repositories");
	const id = await api.start();
	const filed = () => viewer.result.current.repositories.get(id);
	expect(filed()).toBe(REPOSITORY.fullName);

	await api.refetch("cloudWorkspace.repositories");
	expect(filed()).toBe(REPOSITORY.fullName);

	api.insert();
	await api.answerCreate();
	await api.answer("cloudWorkspace.list");
	await api.answer("cloudWorkspace.repositories");
	expect(filed()).toBe(REPOSITORY.fullName);
});

test("a create without a chat holds requests to its box until the create answers", async () => {
	const api = renderCreate();
	const id = await api.start();
	const hostUrl = cloudHostUrl(GATE_ORIGIN, id);
	expect(hasOrAwaitsHostServiceSecret(hostUrl)).toBe(true);

	await api.answerCreate();
	expect(hasOrAwaitsHostServiceSecret(hostUrl)).toBe(false);
});
