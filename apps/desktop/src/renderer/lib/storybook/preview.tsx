import "./electronPreloadStub";
import type { Preview } from "@storybook/react-vite";
import { createCollection, localOnlyCollectionOptions } from "@tanstack/db";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { TRPCLink } from "@trpc/client";
import type { AnyRouter } from "@trpc/server";
import { observable } from "@trpc/server/observable";
import { useState } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import {
	CollectionsContext,
	type CollectionsContextType,
} from "renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider";
import {
	type CloudTrpcMocks,
	MockCloudTrpcProvider,
} from "./MockCloudTrpcProvider";

const STORY_ORGANIZATION_ID = "story-organization";

// Stories have no main process and no cloud: every call stays pending, so components show their loading state.
function unansweredLink<TRouter extends AnyRouter>(): TRPCLink<TRouter> {
	return () => () => observable(() => {});
}

// Every collection is empty in a story. A component that needs rows takes them as props.
function createStoryCollections(): CollectionsContextType {
	const collections = new Map<string, unknown>();
	return new Proxy(
		{
			activeOrganizationId: STORY_ORGANIZATION_ID,
			switchOrganization: async () => {},
		},
		{
			get(target, property, receiver) {
				if (typeof property === "symbol" || property in target) {
					return Reflect.get(target, property, receiver);
				}
				if (!collections.has(property)) {
					collections.set(
						property,
						createCollection(
							localOnlyCollectionOptions({
								id: `story-${property}`,
								getKey: (row: { id: string }) => row.id,
							}),
						),
					);
				}
				return collections.get(property);
			},
		},
	) as unknown as CollectionsContextType;
}

function DesktopStoryProviders({ children }: { children: React.ReactNode }) {
	const [queryClient] = useState(() => new QueryClient());
	const [electronClient] = useState(() =>
		electronTrpc.createClient({ links: [unansweredLink()] }),
	);
	const [cloudClient] = useState(() =>
		cloudTrpc.createClient({ links: [unansweredLink()] }),
	);
	const [collections] = useState(createStoryCollections);
	return (
		<QueryClientProvider client={queryClient}>
			<electronTrpc.Provider client={electronClient} queryClient={queryClient}>
				<cloudTrpc.Provider client={cloudClient} queryClient={queryClient}>
					<CollectionsContext.Provider value={collections}>
						{children}
					</CollectionsContext.Provider>
				</cloudTrpc.Provider>
			</electronTrpc.Provider>
		</QueryClientProvider>
	);
}

const preview: Preview = {
	decorators: [
		(Story, context) => {
			const cloudTrpcMocks = context.parameters.cloudTrpcMocks as
				| CloudTrpcMocks
				| undefined;
			return (
				<DesktopStoryProviders>
					{cloudTrpcMocks ? (
						<MockCloudTrpcProvider mocks={cloudTrpcMocks}>
							<Story />
						</MockCloudTrpcProvider>
					) : (
						<Story />
					)}
				</DesktopStoryProviders>
			);
		},
	],
};

export default preview;
