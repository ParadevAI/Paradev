import type { Meta, StoryObj } from "@storybook/react-vite";
import { CircleDashedIcon, CircleDotIcon, FolderGit2Icon } from "lucide-react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { ComposerMentionEntry } from "../../types";
import { MentionSubmenu, type MentionSubmenuProps } from "./MentionSubmenu";

function issue(
	id: string,
	description: string,
	started = false,
): ComposerMentionEntry {
	return {
		id,
		label: id,
		description,
		icon: started ? (
			<CircleDotIcon className="size-4 text-amber-500" />
		) : (
			<CircleDashedIcon className="size-4" />
		),
		select: () => {},
	};
}

const ISSUES = [
	issue("PARA-3508", "Rename the v2Project and v2Workspace cloud procedures"),
	issue("PARA-3521", "Relay reconnect loop after the laptop wakes", true),
	issue("PARA-3530", "Composer drops a pasted image when the upload is slow"),
	issue(
		"PARA-3544",
		"Cloud workspace stays in Starting after a failed boot",
		true,
	),
	issue("PARA-3549", "Sidebar tag folders lose their order on restart"),
];

const WORKSPACES = [
	"research-best-setup-storybook",
	"fix-relay-reconnect-loop",
	"mention-registry-providers",
	"cloud-usage-overage-copy",
	"desktop-canary-notarization",
	"mobile-live-activity",
	"host-service-oom-worktrees",
	"i18n-catalog-conflicts",
	"plugins-publish-bump",
	"terminal-scroll-anchor",
	"browser-pane-zoom",
	"chat-interrupt-on-quit",
	"per-file-staging",
	"download-page-arch-detection",
].map(
	(name): ComposerMentionEntry => ({
		id: name,
		label: name,
		icon: <FolderGit2Icon className="size-4" />,
		select: () => {},
	}),
);

type Provider = MentionSubmenuProps["provider"];

const linear = (search: (query: string) => Promise<ComposerMentionEntry[]>) =>
	({
		id: "linear-issues",
		title: "Linear issues",
		priority: 3,
		browse: { label: "Linear issues", placeholder: "Search Linear…" },
		source: { kind: "search", emptyState: "No matching issues", search },
	}) satisfies Provider;

const searchIssues = async (query: string) =>
	ISSUES.filter((entry) =>
		`${entry.label} ${entry.description}`
			.toLowerCase()
			.includes(query.toLowerCase()),
	);

const LINEAR_PROVIDER = linear(searchIssues);

const LINEAR_NEVER_ANSWERS = linear(() => new Promise(() => {}));

const LINEAR_CUSTOM_LOADING: Provider = {
	...LINEAR_NEVER_ANSWERS,
	source: { ...LINEAR_NEVER_ANSWERS.source, loadingState: "Searching Linear…" },
};

const LINEAR_SEARCH_FAILS = linear(async () => {
	throw new Error("Linear is not connected");
});

const WORKSPACE_PROVIDER: Provider = {
	id: "workspaces",
	title: "Workspaces",
	priority: 2,
	browse: { label: "Workspaces", placeholder: "Filter workspaces…" },
	source: { kind: "static", load: () => WORKSPACES },
};

const meta = {
	title: "Chat/PromptInput/MentionSubmenu",
	component: MentionSubmenu,
	args: {
		provider: LINEAR_PROVIDER,
		onSelect: fn(),
		onBack: fn(),
		onClose: fn(),
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof MentionSubmenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SearchResults: Story = {
	parameters: { a11y: { test: "error" } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("dialog", { name: "Linear issues" }),
		).toBeVisible();
		const options = await canvas.findAllByRole("option");
		await expect(options).toHaveLength(5);
		await expect(options[0]).toHaveAttribute("aria-selected", "true");
		await waitFor(() =>
			expect(canvas.getByPlaceholderText("Search Linear…")).toHaveFocus(),
		);
	},
};

export const Loading: Story = {
	args: { provider: LINEAR_NEVER_ANSWERS },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Loading…")).toBeVisible();
		await expect(canvas.queryByRole("option")).toBeNull();
	},
};

export const LoadingWithProviderText: Story = {
	args: { provider: LINEAR_CUSTOM_LOADING },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Searching Linear…"),
		).toBeVisible();
	},
};

export const FilteredByQuery: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findAllByRole("option");
		await userEvent.type(
			canvas.getByPlaceholderText("Search Linear…"),
			"relay",
		);
		await waitFor(() => expect(canvas.getAllByRole("option")).toHaveLength(1));
		await expect(canvas.getByText("PARA-3521")).toBeVisible();
	},
};

export const NoSearchResults: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findAllByRole("option");
		await userEvent.type(
			canvas.getByPlaceholderText("Search Linear…"),
			"notarization",
		);
		await expect(await canvas.findByText("No matching issues")).toBeVisible();
		await expect(canvas.queryByRole("option")).toBeNull();
	},
};

export const SearchFailed: Story = {
	args: { provider: LINEAR_SEARCH_FAILS },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(canvas.getByRole("status")).toHaveTextContent("Search failed"),
		);
		await expect(
			within(canvas.getByRole("listbox")).getByText("Search failed"),
		).toBeVisible();
		await expect(canvas.queryByText("No matching issues")).toBeNull();
	},
};

export const LongStaticList: Story = {
	args: { provider: WORKSPACE_PROVIDER },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findAllByRole("option")).toHaveLength(14);
		const input = canvas.getByPlaceholderText("Filter workspaces…");
		await waitFor(() => expect(input).toHaveFocus());
		await userEvent.keyboard("{ArrowUp}");
		const last = canvas.getByRole("option", {
			name: "download-page-arch-detection",
		});
		await waitFor(() => expect(last).toHaveAttribute("aria-selected", "true"));
		const list = canvas.getByRole("listbox").firstElementChild;
		if (!list) throw new Error("The submenu has no list");
		await waitFor(() =>
			expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
				list.getBoundingClientRect().bottom,
			),
		);
	},
};

export const KeyboardPickBackAndClose: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findAllByRole("option");
		const input = canvas.getByPlaceholderText("Search Linear…");
		await waitFor(() => expect(input).toHaveFocus());
		await userEvent.keyboard("{ArrowDown}");
		const second = canvas.getAllByRole("option")[1];
		await waitFor(() =>
			expect(second).toHaveAttribute("aria-selected", "true"),
		);
		await expect(input).toHaveAttribute("aria-activedescendant", second?.id);
		await userEvent.keyboard("{Enter}");
		await expect(args.onSelect).toHaveBeenCalledWith(
			expect.objectContaining({ id: "PARA-3521" }),
		);
		await userEvent.keyboard("{ArrowLeft}");
		await expect(args.onBack).toHaveBeenCalledTimes(1);
		await userEvent.click(canvas.getByRole("button", { name: "Back" }));
		await expect(args.onBack).toHaveBeenCalledTimes(2);
		await userEvent.click(input);
		await userEvent.keyboard("{Escape}");
		await expect(args.onClose).toHaveBeenCalledTimes(1);
	},
};
