import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileIcon, FolderSearchIcon, SearchIcon } from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { ExploringGroup, type ExploringGroupItem } from "./exploring-group";

function read(path: string, isPending = false): ExploringGroupItem {
	return {
		icon: FileIcon,
		title: isPending ? "Reading" : "Read",
		subtitle: path,
		isPending,
		isError: false,
		onClick: fn(),
	};
}

function grep(pattern: string, isPending = false): ExploringGroupItem {
	return {
		icon: SearchIcon,
		title: isPending ? "Searching" : "Grepped",
		subtitle: pattern,
		isPending,
		isError: false,
	};
}

const DONE_ITEMS: ExploringGroupItem[] = [
	{
		icon: FolderSearchIcon,
		title: "Found 12 files",
		subtitle: "packages/ui/src/components/ai-elements/*.tsx",
		isPending: false,
		isError: false,
	},
	read("packages/ui/src/components/ai-elements/tool-call-row.tsx"),
	grep("ToolCallRow"),
	read("packages/ui/src/components/ai-elements/bash-tool.tsx"),
];

const MANY_ITEMS: ExploringGroupItem[] = [
	...DONE_ITEMS,
	read("packages/ui/src/components/ai-elements/read-file-tool.tsx"),
	read("packages/ui/src/components/ai-elements/web-fetch-tool.tsx"),
	grep("isNotConfigured"),
	read("packages/ui/src/components/ai-elements/web-search-tool.tsx"),
	read("packages/chat-ui/src/components/ToolCallBlock/ToolCallBlock.tsx", true),
];

const meta = {
	title: "AI Elements/ExploringGroup",
	component: ExploringGroup,
	args: {
		items: DONE_ITEMS,
		isStreaming: false,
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
} satisfies Meta<typeof ExploringGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Explored: Story = {};

export const ExploredExpanded: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByText("Explored"));
		await expect(canvas.getAllByText(/^(Read|Grepped)$/)[0]).toBeVisible();
	},
};

export const Exploring: Story = {
	args: {
		isStreaming: true,
		items: [...DONE_ITEMS.slice(0, 2), grep("ToolCallRow", true)],
	},
};

export const ExploringManyItems: Story = {
	args: {
		isStreaming: true,
		items: MANY_ITEMS,
	},
};

export const SingleFile: Story = {
	args: {
		items: [read("apps/desktop/src/renderer/stores/tabs.ts")],
	},
};

export const SearchesOnly: Story = {
	args: {
		items: [grep("persistTabOrder"), grep("onDragEnd"), grep("useTabsStore")],
	},
	play: ExploredExpanded.play,
};

export const KeyboardToggle: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const header = canvas.getByRole("button", { name: /Explored/ });
		await expect(header).toHaveAttribute("aria-expanded", "false");
		header.focus();
		await userEvent.keyboard("{Enter}");
		await expect(header).toHaveAttribute("aria-expanded", "true");
		await expect(canvas.getAllByText(/^(Read|Grepped)$/)[0]).toBeVisible();
	},
};

export const WithFailedItem: Story = {
	args: {
		items: [
			...DONE_ITEMS,
			{
				...read("apps/desktop/src/main/missing-module.ts"),
				isError: true,
			},
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: /Explored/ }));
		await expect(canvas.getByRole("img", { name: "Failed" })).toBeVisible();
	},
};
