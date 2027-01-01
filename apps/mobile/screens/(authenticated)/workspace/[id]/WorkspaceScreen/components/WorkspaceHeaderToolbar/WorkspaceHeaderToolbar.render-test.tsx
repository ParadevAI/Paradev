import { afterAll, afterEach, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { WorkspaceHeaderActions } from "./WorkspaceHeaderToolbar";

registerDom();
afterAll(unregisterDom);

const Group = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
const Item = ({
	children,
	onPress,
}: {
	children?: ReactNode;
	onPress?: () => void;
}) => (
	<button type="button" onClick={onPress}>
		{children}
	</button>
);

mockNative({
	"@/lib/agent-icons": { agentIconSource: () => undefined },
	"@/lib/navigation": {
		HeaderToolbar: Object.assign(Group, {
			Menu: Group,
			MenuAction: Item,
			MenuSection: Group,
			Submenu: Group,
		}),
	},
});
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { WorkspaceHeaderToolbar } = await import("./WorkspaceHeaderToolbar");
afterEach(cleanup);

test("Files changed opens from the workspace menu with no chat open", () => {
	const filesChanged = mock(() => {});
	const view = render(
		<WorkspaceHeaderToolbar
			actions={{
				current: { filesChanged } as unknown as WorkspaceHeaderActions,
			}}
			activeTerminalId={null}
			badge={undefined}
			canDelete={false}
			cloud={false}
			newSessionItems={null}
			pinned={false}
			rows={[]}
		/>,
	);
	fireEvent.click(view.getByText("Files changed"));
	expect(filesChanged).toHaveBeenCalledTimes(1);
});
