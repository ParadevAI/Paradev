import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { Avatar } from "./Avatar";

const PORTRAIT = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2563eb"/><circle cx="32" cy="24" r="12" fill="#bfdbfe"/><path d="M8 64c0-14 10-24 24-24s24 10 24 24z" fill="#bfdbfe"/></svg>',
)}`;

const SIZES = ["xs", "sm", "md", "lg", "xl"] as const;

const meta = {
	title: "Atoms/Avatar",
	component: Avatar,
	args: { fullName: "Maya Okafor" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Initials: Story = {};

export const WithImage: Story = { args: { image: PORTRAIT } };

export const NextToName: Story = {
	args: { image: PORTRAIT },
	render: (args) => (
		<button type="button" className="flex items-center gap-2">
			<Avatar {...args} size="sm" />
			<span>{args.fullName}</span>
		</button>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(canvasElement.querySelector("img")).not.toBeNull(),
		);
		await expect(canvas.getByRole("button")).toHaveAccessibleName(
			"Maya Okafor",
		);
	},
};

export const NextToNameWithoutPhoto: Story = {
	render: NextToName.render,
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button"),
		).toHaveAccessibleName("Maya Okafor");
	},
};

export const StandingAlone: Story = {
	args: { image: PORTRAIT, alt: "Maya Okafor" },
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(within(canvasElement).getByRole("img")).toHaveAccessibleName(
				"Maya Okafor",
			),
		);
	},
};

export const SingleName: Story = { args: { fullName: "Claude" } };

export const ThreePartName: Story = {
	args: { fullName: "Ana Maria de la Cruz" },
};

export const NoName: Story = { args: { fullName: null } };

export const BrokenImage: Story = {
	args: { image: "data:image/png;base64,AAAA" },
};

export const Sizes: Story = {
	render: (args) => (
		<div className="flex items-end gap-4">
			{SIZES.map((size) => (
				<Avatar key={size} {...args} size={size} />
			))}
		</div>
	),
};

export const SizesWithImage: Story = {
	args: { image: PORTRAIT },
	render: Sizes.render,
};

export const CustomShape: Story = {
	args: { size: "lg", className: "rounded-md ring-2 ring-border" },
};

export const StandingAloneWithoutPhoto: Story = {
	args: { alt: "Maya Okafor" },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("img")).toHaveAccessibleName(
			"Maya Okafor",
		);
	},
};
