import { useRoute } from "expo-router";
import { createContext, useContext } from "react";

/** Keys of the routes that show the drawer's menu button in place of Back. */
export const DrawerRoutesContext = createContext<ReadonlySet<string>>(
	new Set(),
);

export function useWorkspaceDrawerOffered(): boolean {
	const route = useRoute();
	return useContext(DrawerRoutesContext).has(route.key);
}
