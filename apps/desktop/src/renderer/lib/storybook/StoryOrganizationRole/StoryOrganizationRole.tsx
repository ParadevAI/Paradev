import type { Decorator } from "@storybook/react-vite";
import type { OrganizationRole } from "@superset/shared/auth";
import { createContext, useContext } from "react";

const StoryOrganizationRoleContext = createContext<OrganizationRole | null>(
	null,
);

/** Storybook loads this in place of the hook, which reads the session. Null is the hook's loading answer. */
export function useOrganizationRole(): OrganizationRole | null {
	return useContext(StoryOrganizationRoleContext);
}

export function withOrganizationRole(role: OrganizationRole): Decorator {
	return (Story) => (
		<StoryOrganizationRoleContext.Provider value={role}>
			<Story />
		</StoryOrganizationRoleContext.Provider>
	);
}
