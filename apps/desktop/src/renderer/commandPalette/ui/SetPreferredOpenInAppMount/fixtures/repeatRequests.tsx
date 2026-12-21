import { expect, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

if (!GlobalRegistrator.isRegistered) GlobalRegistrator.register();
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const savedApps: string[] = [];
mock.module(
	"renderer/routes/_authenticated/hooks/useDashboardSidebarState",
	() => ({
		useDashboardSidebarState: () => ({ ensureProjectInSidebar: () => {} }),
	}),
);
mock.module(
	"renderer/routes/_authenticated/providers/CollectionsProvider",
	() => ({
		useCollections: () => ({
			sidebarProjects: {
				update: (
					_projectId: string,
					apply: (draft: { defaultOpenInApp?: string }) => void,
				) => {
					const draft: { defaultOpenInApp?: string } = {};
					apply(draft);
					if (draft.defaultOpenInApp) savedApps.push(draft.defaultOpenInApp);
				},
			},
		}),
	}),
);
const { act, render } = await import("@testing-library/react");
const { SetPreferredOpenInAppMount } = await import(
	"../SetPreferredOpenInAppMount"
);
const { useSetPreferredOpenInAppIntent } = await import(
	"renderer/stores/set-preferred-open-in-app-intent"
);

test("saves the app of every request, not only the first", () => {
	render(<SetPreferredOpenInAppMount />);
	const { request } = useSetPreferredOpenInAppIntent.getState();
	act(() => request({ projectId: "project", app: "cursor" }));
	act(() => request({ projectId: "project", app: "zed" }));
	expect(savedApps).toEqual(["cursor", "zed"]);
});
