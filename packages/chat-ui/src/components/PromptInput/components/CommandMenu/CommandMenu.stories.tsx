import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	ArrowUpRightIcon,
	BoxIcon,
	CpuIcon,
	GitPullRequestArrowIcon,
	LightbulbIcon,
	MessageSquarePlusIcon,
	ShieldCheckIcon,
	ZapIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { PromptInputCommand } from "../../types";
import { CommandMenu } from "./CommandMenu";

function command(
	id: string,
	title: string,
	description: string,
	extra: {
		group?: string;
		hint?: string;
		icon?: ReactNode;
		rightIcon?: ReactNode;
	} = {},
): PromptInputCommand {
	return { id, title, description, onSelect: () => {}, ...extra };
}

const SESSION_COMMANDS = [
	command("plan", "Plan", "Draft a plan before any file changes", {
		icon: <LightbulbIcon />,
	}),
	command("model", "Model", "Switch the model for this chat", {
		icon: <CpuIcon />,
		hint: "Opus 4.5",
	}),
	command("compact", "Compact", "Summarize the conversation to free context", {
		icon: <BoxIcon />,
	}),
	command("new-chat", "New chat", "Start a new chat in this workspace", {
		icon: <MessageSquarePlusIcon />,
	}),
];

const GROUPED_COMMANDS = [
	...SESSION_COMMANDS.map((item) => ({ ...item, group: "Session" })),
	command("review", "Review", "Review the diff against main", {
		group: "Skills",
		icon: <ShieldCheckIcon />,
	}),
	command("create-pr", "create-pr", "Open a pull request with gh", {
		group: "Skills",
		icon: <GitPullRequestArrowIcon />,
	}),
	command("ci-check", "ci-check", "Run lint, typecheck and tests", {
		group: "Skills",
	}),
];

const MANY_COMMANDS = [
	"db-migrations",
	"cdp-verification",
	"trpc-compat",
	"ticket-format",
	"incident-triage",
	"mobile-sim-verification",
	"refresh-compare-pages",
	"respond-to-pr-comments",
	"clean-neon-branches",
	"canaryrelease",
	"deslop",
	"create-plan",
	"task-run",
	"land",
	"redesign",
	"autumn",
	"dev-doctor",
	"verify-sandbox-asleep",
].map((id) => command(id, id, "Project skill", { group: "Skills" }));

const meta = {
	title: "Chat/PromptInput/CommandMenu",
	component: CommandMenu,
	args: {
		commands: SESSION_COMMANDS,
		selectedIndex: 0,
		onHighlight: fn(),
		onSelect: fn(),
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
} satisfies Meta<typeof CommandMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstRowSelected: Story = {
	play: async ({ canvasElement }) => {
		const options = within(canvasElement).getAllByRole("option");
		await expect(options).toHaveLength(4);
		await expect(options[0]).toHaveAttribute("aria-selected", "true");
		await expect(options[1]).toHaveAttribute("aria-selected", "false");
	},
};

export const NothingSelected: Story = {
	args: { selectedIndex: null },
	play: async ({ canvasElement }) => {
		for (const option of within(canvasElement).getAllByRole("option")) {
			await expect(option).toHaveAttribute("aria-selected", "false");
		}
	},
};

export const SingleMatch: Story = {
	args: {
		commands: [
			command(
				"compact",
				"Compact",
				"Summarize the conversation to free context",
			),
		],
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getAllByRole("option")).toHaveLength(1);
	},
};

export const Grouped: Story = {
	args: { commands: GROUPED_COMMANDS, selectedIndex: 5 },
	parameters: { a11y: { test: "error" } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Session")).toBeVisible();
		await expect(canvas.getByText("Skills")).toBeVisible();
		await expect(
			within(canvas.getByRole("group", { name: "Skills" })).getByRole(
				"option",
				{ name: /create-pr/ },
			),
		).toHaveAttribute("aria-selected", "true");
	},
};

export const LongTextTruncated: Story = {
	args: {
		selectedIndex: 1,
		commands: [
			command(
				"model",
				"Model",
				"Switch the model for this chat. The next message uses the new model and earlier messages keep the model that wrote them.",
				{
					icon: <CpuIcon />,
					hint: "claude-opus-4-5-20251101 with extended thinking",
					rightIcon: <ArrowUpRightIcon className="size-4" />,
				},
			),
			command(
				"continue-in-new-chat",
				"Continue in new chat",
				"Carry a summary of this conversation, the open pull request and the files changed so far into a new chat",
				{ icon: <ZapIcon /> },
			),
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const description = canvas.getByText(/^Switch the model for this chat/);
		await expect(description.scrollWidth).toBeGreaterThan(
			description.clientWidth,
		);
		await expect(canvas.getByText("Continue in new chat")).toBeVisible();
	},
};

export const ManyScrolledToSelection: Story = {
	args: { commands: MANY_COMMANDS, selectedIndex: MANY_COMMANDS.length - 1 },
	play: async ({ canvasElement }) => {
		const list = within(canvasElement).getByRole("listbox");
		const last = within(list).getByRole("option", {
			name: /verify-sandbox-asleep/,
		});
		await waitFor(() => {
			const listBox = list.getBoundingClientRect();
			const row = last.getBoundingClientRect();
			expect(row.bottom).toBeLessThanOrEqual(listBox.bottom);
			expect(row.top).toBeGreaterThanOrEqual(listBox.top);
		});
	},
};

export const NoMatches: Story = {
	args: { commands: [] },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole("listbox")).toBeNull();
	},
};

export const HoverAndPick: Story = {
	args: { commands: GROUPED_COMMANDS },
	play: async ({ args, canvasElement }) => {
		const review = within(canvasElement).getByRole("option", {
			name: /Review/,
		});
		await userEvent.hover(review);
		await waitFor(() => expect(args.onHighlight).toHaveBeenCalledWith(4));
		await userEvent.click(review);
		await expect(args.onSelect).toHaveBeenCalledWith(
			expect.objectContaining({ id: "review" }),
		);
	},
};
