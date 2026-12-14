import { expect, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

if (!GlobalRegistrator.isRegistered) GlobalRegistrator.register();
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const quickCreateWorkspace = mock((_projectId: string | null) => {});
mock.module("renderer/hooks/useQuickCreateWorkspace", () => ({
	useQuickCreateWorkspace: () => quickCreateWorkspace,
}));
const { act, render } = await import("@testing-library/react");
const { QuickCreateWorkspaceMount } = await import(
	"../QuickCreateWorkspaceMount"
);
const { useQuickCreateWorkspaceIntent } = await import(
	"renderer/stores/quick-create-workspace-intent"
);

test("creates a workspace for every request, not only the first", () => {
	render(<QuickCreateWorkspaceMount />);
	const { request } = useQuickCreateWorkspaceIntent.getState();
	act(() => request("project"));
	act(() => request("project"));
	expect(quickCreateWorkspace.mock.calls).toEqual([["project"], ["project"]]);
});
