import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ContextType } from "react";
import { env } from "renderer/env.renderer";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	ChatPaneActionsProvider,
	type OpenLink,
	type OpenPage,
} from "../../providers/ChatPaneActionsProvider";
import {
	expectInside,
	expectNoPageScroll,
	freezeTime,
	NARROW_PANE,
	paneOf,
	StoryTrpc,
	storyPane,
	WIDE_PANE,
} from "../../utils/chatStoryKit";
import { withStoryRouter } from "../../utils/chatStoryKit/fixtures/storyRouter";
import { LOCAL_PATH_PREFIX } from "../../utils/remarkLocalPathLinks";
import { ChatLink } from "./ChatLink";

const WEB = env.NEXT_PUBLIC_WEB_URL.replace(/\/$/, "");
const PR_URL = "https://github.com/example-org/relay/pull/482";
const LONG_URL = `https://docs.example.com/relay/backoff/${"exponential-backoff-with-jitter-".repeat(4)}ceiling?tab=desktop`;
const LONG_PATH =
	"packages/host-service/src/terminal/session/reconnect/strategies/exponentialBackoffWithJitterAndCeiling.ts:128";

const hostWorkspaces = {
	workspaces: [{ id: "ws-relay", name: "fix-relay-reconnect-loop" }],
	isReady: true,
} as unknown as NonNullable<ContextType<typeof HostWorkspacesContext>>;

const openLink = fn<OpenLink>(() => true);
const openPage = fn<OpenPage>();

const workItem = {
	title: "Keep the reconnect attempt count across close events",
	state: "open",
	draft: false,
	stateReason: null,
	summary:
		"The desktop app reconnects every few seconds because the delay resets on every close event.",
	author: { login: "relay-dev", avatarUrl: null },
	baseRefName: "main",
	headRefName: "fix/relay-backoff",
	labels: [{ name: "bug", color: "d73a4a" }],
	assignees: [{ login: "relay-dev", avatarUrl: null }],
	updatedAt: "2026-12-04T18:00:00.000Z",
};

function withActions(workspaceId?: string) {
	return (Story: () => React.JSX.Element) => (
		<ChatPaneActionsProvider
			openLink={openLink}
			openPage={openPage}
			workspaceId={workspaceId}
		>
			<Story />
		</ChatPaneActionsProvider>
	);
}

const meta = {
	component: ChatLink,
	decorators: [
		(Story) => (
			<p className="font-sans text-sm leading-6">
				The fix is described in <Story /> and ships with the next release.
			</p>
		),
		paneOf(480),
		(Story) => (
			<HostWorkspacesContext.Provider value={hostWorkspaces}>
				<StoryTrpc
					cloud={{
						"environment.get": () => ({ id: "env-1", name: "Staging box" }),
					}}
					workspace={{ "github.getWorkItem": () => workItem }}
				>
					<Story />
				</StoryTrpc>
			</HostWorkspacesContext.Provider>
		),
		withStoryRouter,
	],
	beforeEach: () => freezeTime(new Date("2026-12-04T20:00:00.000Z")),
	args: {
		href: "https://docs.example.com/relay/backoff",
		children: "the backoff notes",
	},
} satisfies Meta<typeof ChatLink>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WebLink: Story = {};

export const WebLinkMenu: Story = {
	decorators: [withActions()],
	play: async ({ canvasElement }) => {
		await userEvent.pointer({
			keys: "[MouseRight]",
			target: within(canvasElement).getByRole("link"),
		});
		const menu = await within(document.body).findByRole("menu");
		await waitFor(() => expect(menu).toBeVisible());
	},
};

export const ServiceUnfurl: Story = {
	args: {
		href: "https://linear.app/example/issue/REL-482",
		children: "https://linear.app/example/issue/REL-482",
	},
};

export const PullRequestWithoutWorkspace: Story = {
	args: { href: PR_URL, children: PR_URL },
};

export const PullRequestHoverCard: Story = {
	decorators: [withActions("ws-relay")],
	args: { href: PR_URL, children: PR_URL },
	play: async ({ canvasElement }) => {
		within(canvasElement).getByRole("link").focus();
		const card = await within(document.body).findByRole(
			"link",
			{ name: workItem.title },
			{ timeout: 3000 },
		);
		await waitFor(() => expect(card).toBeVisible());
	},
};

export const FilePath: Story = {
	decorators: [withActions()],
	args: {
		href: `${LOCAL_PATH_PREFIX}${encodeURIComponent("src/relay/reconnect.ts:12")}`,
		children: "src/relay/reconnect.ts:12",
	},
	play: async ({ canvasElement }) => {
		openLink.mockClear();
		await userEvent.tab();
		await userEvent.keyboard("{Enter}");
		await expect(openLink).toHaveBeenCalledWith(
			"src/relay/reconnect.ts:12",
			expect.anything(),
		);
		await expect(within(canvasElement).getByRole("link")).toHaveFocus();
	},
};

export const PageLink: Story = {
	decorators: [withActions()],
	args: {
		href: `${WEB}/page/relay-backoff-plan`,
		children: `${WEB}/page/relay-backoff-plan`,
	},
	play: async ({ canvasElement }) => {
		openPage.mockClear();
		await userEvent.click(within(canvasElement).getByRole("link"));
		await expect(openPage).toHaveBeenCalledWith(
			`${WEB}/page/relay-backoff-plan`,
			expect.anything(),
		);
	},
};

export const TaskLink: Story = {
	args: { href: `${WEB}/tasks/REL-482`, children: `${WEB}/tasks/REL-482` },
};

export const PluginLink: Story = {
	args: { href: `${WEB}/plugins/linear`, children: `${WEB}/plugins/linear` },
};

export const EnvironmentLink: Story = {
	args: {
		href: `${WEB}/environments/env-1`,
		children: `${WEB}/environments/env-1`,
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Staging box"),
		).toBeVisible();
	},
};

export const WorkspaceLink: Story = {
	args: {
		href: `${WEB}/workspaces/ws-relay`,
		children: `${WEB}/workspaces/ws-relay`,
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("fix-relay-reconnect-loop"),
		).toBeVisible();
	},
};

export const UnknownWorkspaceLink: Story = {
	args: {
		href: `${WEB}/workspaces/ws-gone`,
		children: `${WEB}/workspaces/ws-gone`,
	},
};

export const NoHref: Story = {
	args: { href: undefined, children: "a link with no address" },
};

export const LongUrlNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: { href: LONG_URL, children: LONG_URL },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, [within(pane).getByRole("link")]);
		await expectNoPageScroll(canvasElement);
	},
};

export const LongFilePathNarrow: Story = {
	decorators: [withActions(), paneOf(NARROW_PANE)],
	args: {
		href: `${LOCAL_PATH_PREFIX}${encodeURIComponent(LONG_PATH)}`,
		children: LONG_PATH,
	},
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, [within(pane).getByRole("link")]);
		await expectNoPageScroll(canvasElement);
	},
};

export const Wide: Story = {
	parameters: {
		layoutChecks: {
			wide: "The story pane is wider than the pane of the meta on purpose",
		},
	},
	decorators: [paneOf(WIDE_PANE)],
	args: { href: LONG_URL, children: LONG_URL },
};
