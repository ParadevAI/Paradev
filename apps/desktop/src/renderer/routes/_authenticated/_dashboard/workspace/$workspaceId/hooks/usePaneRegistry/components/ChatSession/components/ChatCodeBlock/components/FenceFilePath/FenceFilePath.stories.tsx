import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	ChatPaneActionsProvider,
	type OpenLink,
} from "../../../../providers/ChatPaneActionsProvider";
import {
	expectInside,
	expectMinWidth,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
	WIDE_PANE,
} from "../../../../utils/chatStoryKit";
import { LONG_PATH } from "../../fixtures";
import { FenceFilePath } from "./FenceFilePath";

const openLink = fn<OpenLink>(() => true);

const withOpenLink = (Story: () => React.JSX.Element) => (
	<ChatPaneActionsProvider openLink={openLink}>
		<Story />
	</ChatPaneActionsProvider>
);

const meta = {
	component: FenceFilePath,
	decorators: [paneOf(400)],
	args: {
		file: {
			path: "src/relay/reconnect.ts",
			fileName: "reconnect.ts",
			href: "src/relay/reconnect.ts:12",
		},
	},
} satisfies Meta<typeof FenceFilePath>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ReadOnly: Story = {};

export const Openable: Story = {
	decorators: [withOpenLink],
	play: async ({ canvasElement }) => {
		openLink.mockClear();
		await userEvent.tab();
		const path = within(canvasElement).getByRole("button", {
			name: "src/relay/reconnect.ts",
		});
		await expect(path).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(openLink).toHaveBeenCalledWith(
			"src/relay/reconnect.ts:12",
			expect.anything(),
		);
	},
};

const longFile = {
	path: LONG_PATH,
	fileName: "exponentialBackoffWithJitterAndCeiling.ts",
	href: `${LONG_PATH}:1`,
};

export const LongPathNarrow: Story = {
	decorators: [withOpenLink, paneOf(NARROW_PANE)],
	args: { file: longFile },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		const path = within(pane).getByRole("button", { name: LONG_PATH });
		await expectInside(pane, [path]);
		await expectMinWidth(path, 120);
		await expectNoPageScroll(canvasElement);
	},
};

export const LongPathWide: Story = {
	parameters: {
		layoutChecks: {
			wide: "The story pane is wider than the pane of the meta on purpose",
		},
	},
	decorators: [paneOf(WIDE_PANE)],
	args: { file: longFile },
};
