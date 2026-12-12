import { env } from "renderer/env.renderer";
import { useNotificationStore } from "renderer/stores/notifications";
import {
	SIDEBAR_LANES,
	useSidebarLaneOrderStore,
} from "renderer/stores/sidebar-lane-order";
import { useSidebarSectionsCollapseStore } from "renderer/stores/sidebar-sections-collapse";

function requestUrl(input: RequestInfo | URL): string {
	if (typeof input === "string") return input;
	return input instanceof URL ? input.href : input.url;
}

/**
 * Puts the stores the sidebar reads back to their defaults, and leaves each
 * request to the API with no answer. Returns the cleanup for `beforeEach`.
 */
export function prepareSidebarStory(): () => void {
	useSidebarSectionsCollapseStore.setState({
		collapsed: {
			channels: false,
			cloud: false,
			devs: false,
			pinned: false,
			sessions: false,
			workspaces: false,
		},
	});
	useSidebarLaneOrderStore.setState({ order: [...SIDEBAR_LANES] });
	useNotificationStore.setState({
		manualUnread: {},
		terminalSeenAt: {},
		workspaceSeenAt: {},
	});

	const originalFetch = globalThis.fetch;
	globalThis.fetch = ((input, init) =>
		requestUrl(input).startsWith(env.NEXT_PUBLIC_API_URL)
			? new Promise<Response>(() => {})
			: originalFetch(input, init)) as typeof fetch;
	return () => {
		globalThis.fetch = originalFetch;
	};
}
