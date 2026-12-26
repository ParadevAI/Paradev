import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { expect, within } from "storybook/test";
import { linkChip } from "../../../../../../../../utils/linkChip";
import {
	MessageRowStoryHost,
	STORY_WORKSPACE_ID,
} from "../../../../../../utils/messageRowStories";
import { WORKSPACE_URL } from "../../../../fixtures";
import { WorkspaceMessageChip } from "./WorkspaceMessageChip";

const chip = linkChip(WORKSPACE_URL, {
	webUrl: "https://app.paradev.com",
	isDark: true,
});
if (!chip) throw new Error("not a link");

const meta = {
	component: WorkspaceMessageChip,
	args: { chip, link: WORKSPACE_URL, workspaceId: STORY_WORKSPACE_ID },
	decorators: [
		(Story) => (
			<MessageRowStoryHost actions={{ workspaceId: STORY_WORKSPACE_ID }}>
				<Story />
			</MessageRowStoryHost>
		),
	],
} satisfies Meta<typeof WorkspaceMessageChip>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A workspace this host knows: its name. */
export const KnownWorkspace: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("checkout-redesign"),
		).toBeVisible();
	},
};

/** A workspace this host does not know: "Workspace". */
export const UnknownWorkspace: Story = {
	args: { workspaceId: "workspace-elsewhere" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(i18n._(msg({ message: "Workspace" }))),
		).toBeVisible();
	},
};
