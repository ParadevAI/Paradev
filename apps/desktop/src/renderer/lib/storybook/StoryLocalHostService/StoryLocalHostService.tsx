import type { ReactNode } from "react";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";

const NO_HOST = {
	machineId: "story-machine",
	activeHostUrl: null,
	activeOrganizationId: null,
	activeOrganizationName: null,
	hostServiceStatus: "starting" as const,
	waitForHostReady: async () => null,
};

/** A machine whose host service is not up, for a component that only asks for it. */
export function StoryLocalHostService({ children }: { children: ReactNode }) {
	return (
		<LocalHostServiceContext.Provider value={NO_HOST}>
			{children}
		</LocalHostServiceContext.Provider>
	);
}
