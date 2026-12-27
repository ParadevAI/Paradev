import { Trans } from "@lingui/react/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { PageLink } from "../../../PageLink";
import {
	emptyUsage,
	everyBootEndArgs,
	pagesQuery,
	query,
	rangeArgs,
	STORY_TODAY,
	StoryLink,
	withSettingsShell,
	workspaceArgs,
} from "../../fixtures";
import type { CloudBoots, CloudUsage } from "../../types";
import { CloudWorkspacePage } from "./CloudWorkspacePage";

const openWorkspace = () => (
	<PageLink>
		<a href="#workspace">
			<Trans>Workspace</Trans>
		</a>
	</PageLink>
);

/** Stories render as on the web, with no workspace link, unless named for desktop. */
const meta = {
	title: "Cloud usage/Workspace",
	component: CloudWorkspacePage,
	decorators: [withSettingsShell],
	args: {
		Link: StoryLink,
		navigate: () => undefined,
		today: STORY_TODAY,
		paging: {},
		...workspaceArgs("asleep"),
	},
} satisfies Meta<typeof CloudWorkspacePage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Desktop: Story = { args: { openWorkspace } };
export const Web: Story = {};
export const SecondPage: Story = { args: { paging: { page: 2 } } };
export const CustomRange: Story = { args: rangeArgs.workspace };
export const Failed: Story = { args: workspaceArgs("failed") };
export const Running: Story = { args: workspaceArgs("awake") };
export const EveryBootEnd: Story = { args: everyBootEndArgs() };
/** No usage in the period: the name comes from the workspace's usage over all time. */
export const NoUsage: Story = {
	args: {
		workspace: query(emptyUsage),
		boots: pagesQuery<CloudBoots>([]),
	},
};
export const LongNamesDesktop: Story = {
	args: { ...workspaceArgs("long"), openWorkspace },
};
export const Loading: Story = {
	args: {
		workspace: query<CloudUsage>(undefined),
		allTime: query<CloudUsage>(undefined),
		boots: pagesQuery<CloudBoots>(undefined),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("heading", { level: 2 }),
		).toHaveAccessibleName("Loading…");
	},
};
