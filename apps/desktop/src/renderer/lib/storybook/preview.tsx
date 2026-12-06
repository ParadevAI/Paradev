import "./electronPreloadStub";
import type { Preview } from "@storybook/react-vite";
import { createCollection, localOnlyCollectionOptions } from "@tanstack/db";
import { QueryClient } from "@tanstack/react-query";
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

const STORY_ORGANIZATION_ID = "story-organization";

// Stories have no main process and no cloud: every call stays pending, so components show their loading state.
function unansweredLink<TRouter extends AnyRouter>(): TRPCLink<TRouter> {
	return () => () => observable(() => {});
}

const emptyCollections = new Map<string, unknown>();

function emptyCollection(name: string): unknown {
	if (!emptyCollections.has(name)) {
		emptyCollections.set(
			name,
			createCollection(
				localOnlyCollectionOptions({
					id: `story-${name}`,
					getKey: (row: { id: string }) => row.id,
				}),
			),
		);
	}
	return emptyCollections.get(name);
}

// Every collection is empty in a story. A component that needs rows takes them as props.
const storyCollections = new Proxy(
	{
		activeOrganizationId: STORY_ORGANIZATION_ID,
		switchOrganization: async () => {},
	},
	{
		get(target, property, receiver) {
			if (typeof property === "symbol" || property in target) {
				return Reflect.get(target, property, receiver);
			}
			return emptyCollection(property);
		},
	},
) as unknown as CollectionsContextType;

function DesktopStoryProviders({ children }: { children: React.ReactNode }) {
	const [queryClient] = useState(() => new QueryClient());
	const [electronClient] = useState(() =>
		electronTrpc.createClient({ links: [unansweredLink()] }),
	);
	const [cloudClient] = useState(() =>
		cloudTrpc.createClient({ links: [unansweredLink()] }),
	);
	return (
		<electronTrpc.Provider client={electronClient} queryClient={queryClient}>
			<cloudTrpc.Provider client={cloudClient} queryClient={queryClient}>
				<CollectionsContext.Provider value={storyCollections}>
					{children}
				</CollectionsContext.Provider>
			</cloudTrpc.Provider>
		</electronTrpc.Provider>
	);
}

const preview: Preview = {
	decorators: [
		(Story) => (
			<DesktopStoryProviders>
				<Story />
			</DesktopStoryProviders>
		),
	],
};

export default preview;
