import type { Decorator } from "@storybook/react-vite";
import { useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, type ReactNode, useState } from "react";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

const OFFLINE_HOST: ComponentProps<
	typeof LocalHostServiceContext.Provider
>["value"] = {
	machineId: "story-machine",
	activeHostUrl: null,
	activeOrganizationId: null,
	activeOrganizationName: null,
	hostServiceStatus: "stopped",
	waitForHostReady: async () => null,
};

const NO_WORKSPACES: ComponentProps<
	typeof HostWorkspacesContext.Provider
>["value"] = {
	workspaces: [],
	archivedWorkspaces: [],
	findWorkspace: () => undefined,
	isReady: true,
	hostsSettled: true,
	cache: {
		resolveHostUrl: () => null,
		isSandboxHost: () => false,
		upsertWorkspace: () => {},
		removeWorkspace: () => {},
		invalidateHost: () => {},
		hasLiveTargets: false,
		refetchAll: async () => {},
	},
};

/** The relay address is read from the API; a story answers it so nothing is sent. */
function RelayAnswered({ children }: { children: ReactNode }) {
	const queryClient = useQueryClient();
	useState(() =>
		queryClient.setQueryData(["relay-endpoint"], {
			url: "wss://relay.example.com",
		}),
	);
	return children;
}

/** A host that is not running: no workspace events, no requests. */
export const offlineHost: Decorator = (Story) => (
	<LocalHostServiceContext.Provider value={OFFLINE_HOST}>
		<HostWorkspacesContext.Provider value={NO_WORKSPACES}>
			<RelayAnswered>
				<Story />
			</RelayAnswered>
		</HostWorkspacesContext.Provider>
	</LocalHostServiceContext.Provider>
);
