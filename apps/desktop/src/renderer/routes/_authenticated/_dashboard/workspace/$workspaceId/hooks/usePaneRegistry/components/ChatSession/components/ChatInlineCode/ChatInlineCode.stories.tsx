import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ChatLinkProvider } from "../../providers/ChatLinkProvider";
import {
	ChatPaneActionsProvider,
	type OpenLink,
} from "../../providers/ChatPaneActionsProvider";
import {
	expectInside,
	expectMinWidth,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
	WIDE_PANE,
} from "../../utils/chatStoryKit";
import { ChatInlineCode } from "./ChatInlineCode";

const LONG_PATH =
	"packages/host-service/src/terminal/session/reconnect/strategies/exponentialBackoffWithJitterAndCeiling.ts:128";

const openLink = fn<OpenLink>(() => true);

const withOpenLink = (Story: () => React.JSX.Element) => (
	<ChatPaneActionsProvider openLink={openLink}>
		<Story />
	</ChatPaneActionsProvider>
);

const meta = {
	component: ChatInlineCode,
	decorators: [
		(Story) => (
			<p className="font-sans text-sm leading-6">
				The delay is set in <Story /> before the socket closes.
			</p>
		),
		paneOf(480),
	],
	args: { children: "src/relay/reconnect.ts:12" },
} satisfies Meta<typeof ChatInlineCode>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PlainCode: Story = { args: { children: "useState" } };

export const FileWithoutWorkspace: Story = {};

export const OpenableFile: Story = {
	decorators: [withOpenLink],
	play: async ({ canvasElement }) => {
		openLink.mockClear();
		await userEvent.tab();
		const chip = within(canvasElement).getByRole("link");
		await expect(chip).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(openLink).toHaveBeenCalledWith(
			"src/relay/reconnect.ts:12",
			expect.anything(),
		);
	},
};

export const OpenableFileMenu: Story = {
	decorators: [withOpenLink],
	play: async ({ canvasElement }) => {
		await userEvent.pointer({
			keys: "[MouseRight]",
			target: within(canvasElement).getByRole("link"),
		});
		const menu = await within(document.body).findByRole("menu");
		await waitFor(() => expect(menu).toBeVisible());
	},
};

export const BareFileName: Story = {
	decorators: [withOpenLink],
	args: { children: "package.json" },
};

export const InsideALink: Story = {
	decorators: [
		(Story) => (
			<a href="#reconnect">
				<ChatLinkProvider>
					<Story />
				</ChatLinkProvider>
			</a>
		),
	],
};

export const LongPathNarrow: Story = {
	decorators: [withOpenLink, paneOf(NARROW_PANE)],
	args: { children: LONG_PATH },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		const chip = within(pane).getByRole("link");
		await expectInside(pane, [chip]);
		await expectMinWidth(chip, 80);
		await expectNoPageScroll(canvasElement);
	},
};

export const LongPathWide: Story = {
	parameters: {
		layoutChecks: {
			wide: "The story pane is wider than the pane of the meta on purpose",
		},
	},
	decorators: [withOpenLink, paneOf(WIDE_PANE)],
	args: { children: LONG_PATH },
};

export const SandboxPath: Story = {
	decorators: [withOpenLink],
	args: { children: "sandbox:/workspace/plans/local/notes.md" },
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("link"));
		await expect(openLink).toHaveBeenCalledWith(
			"plans/local/notes.md",
			expect.anything(),
		);
	},
};
