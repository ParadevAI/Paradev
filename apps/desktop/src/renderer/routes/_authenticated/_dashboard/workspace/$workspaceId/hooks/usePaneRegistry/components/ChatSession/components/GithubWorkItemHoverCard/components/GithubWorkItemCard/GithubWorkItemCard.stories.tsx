import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	ChatPaneActionsProvider,
	type OpenLink,
} from "../../../../providers/ChatPaneActionsProvider";
import {
	expectInside,
	expectNoPageScroll,
	freezeTime,
	NARROW_PANE,
	paneOf,
	storyPane,
} from "../../../../utils/chatStoryKit";
import {
	GithubWorkItemCard,
	type GithubWorkItemGlance,
} from "./GithubWorkItemCard";

const PR_URL = "https://github.com/example-org/relay/pull/482";

const ITEM: GithubWorkItemGlance = {
	title: "Keep the reconnect attempt count across close events",
	state: "open",
	draft: false,
	stateReason: null,
	summary:
		"The desktop app reconnects every few seconds because the delay resets on every close event. This keeps the count and caps the delay at 30 seconds.",
	author: { login: "relay-dev", avatarUrl: null },
	baseRefName: "main",
	headRefName: "fix/relay-backoff",
	labels: [
		{ name: "bug", color: "d73a4a" },
		{ name: "relay", color: "0e8a16" },
	],
	assignees: [
		{ login: "relay-dev", avatarUrl: null },
		{ login: "desktop-dev", avatarUrl: null },
	],
	updatedAt: "2026-12-04T18:00:00.000Z",
};

const UNBROKEN = `fix/${"relay-backoff-with-jitter-".repeat(6)}ceiling`;

const openLink = fn<OpenLink>(() => true);

const meta = {
	component: GithubWorkItemCard,
	decorators: [
		(Story) => (
			<div className="w-[360px] max-w-full rounded-xl border border-foreground/[0.08] bg-popover shadow-xl">
				<Story />
			</div>
		),
		paneOf(400),
	],
	beforeEach: () => freezeTime(new Date("2026-12-04T20:00:00.000Z")),
	args: {
		link: { kind: "pr", owner: "example-org", repo: "relay", number: 482 },
		url: PR_URL,
		load: { status: "ready", item: ITEM },
		onOpen: fn(),
	},
} satisfies Meta<typeof GithubWorkItemCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OpenPullRequest: Story = {};

export const DraftPullRequest: Story = {
	args: { load: { status: "ready", item: { ...ITEM, draft: true } } },
};

export const MergedPullRequest: Story = {
	args: { load: { status: "ready", item: { ...ITEM, state: "merged" } } },
};

export const ClosedPullRequest: Story = {
	args: { load: { status: "ready", item: { ...ITEM, state: "closed" } } },
};

const issue = {
	kind: "issue" as const,
	owner: "example-org",
	repo: "relay",
	number: 97,
};

export const OpenIssue: Story = {
	args: {
		link: issue,
		load: {
			status: "ready",
			item: { ...ITEM, baseRefName: null, headRefName: null },
		},
	},
};

export const CompletedIssue: Story = {
	args: {
		link: issue,
		load: {
			status: "ready",
			item: { ...ITEM, state: "closed", stateReason: "completed" },
		},
	},
};

export const NotPlannedIssue: Story = {
	args: {
		link: issue,
		load: {
			status: "ready",
			item: { ...ITEM, state: "closed", stateReason: "not_planned" },
		},
	},
};

export const Loading: Story = { args: { load: { status: "loading" } } };

export const Unavailable: Story = { args: { load: { status: "unavailable" } } };

export const BareItem: Story = {
	args: {
		load: {
			status: "ready",
			item: {
				...ITEM,
				summary: "",
				author: null,
				labels: [],
				assignees: [],
				baseRefName: null,
				headRefName: null,
			},
		},
	},
};

export const OpensThroughThePane: Story = {
	decorators: [
		(Story) => (
			<ChatPaneActionsProvider openLink={openLink}>
				<Story />
			</ChatPaneActionsProvider>
		),
	],
	play: async ({ args, canvasElement }) => {
		openLink.mockClear();
		await userEvent.click(
			within(canvasElement).getByRole("link", { name: "Open on GitHub" }),
		);
		await expect(openLink).toHaveBeenCalledWith(PR_URL, expect.anything());
		await expect(args.onOpen).toHaveBeenCalled();
	},
};

export const ManyLabelsAndLongTextNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: {
		link: {
			kind: "pr",
			owner: "example-organization-with-a-long-name",
			repo: "relay-service-and-desktop-host-bridge",
			number: 1234567,
		},
		load: {
			status: "ready",
			item: {
				...ITEM,
				title: `Keep the reconnect attempt count across close events so ${UNBROKEN} stops resetting`,
				summary: `${UNBROKEN} ${ITEM.summary.repeat(3)}`,
				author: {
					login: "a-contributor-with-a-very-long-github-login",
					avatarUrl: null,
				},
				baseRefName: "release/desktop-1.24-with-relay-hotfixes",
				headRefName: UNBROKEN,
				labels: [
					{ name: "needs-review-from-the-desktop-team", color: "fbca04" },
					{ name: "relay", color: "0e8a16" },
					{ name: "bug", color: "d73a4a" },
					{ name: "priority: high", color: "b60205" },
					{ name: "not-a-hex", color: "zzz" },
				],
				assignees: [
					{ login: "one", avatarUrl: null },
					{ login: "two", avatarUrl: null },
					{ login: "three", avatarUrl: null },
					{ login: "four", avatarUrl: null },
				],
			},
		},
	},
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, pane.querySelectorAll("span, a, h3, p"));
		await expectNoPageScroll(canvasElement);
	},
};
