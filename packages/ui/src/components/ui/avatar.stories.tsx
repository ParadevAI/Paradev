import type { Meta, StoryObj } from "@storybook/react-vite";
import { Avatar, AvatarFallback, AvatarImage } from "./avatar";

const PHOTO = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0f766e"/><circle cx="32" cy="24" r="12" fill="#ccfbf1"/><path d="M8 64c0-14 10-24 24-24s24 10 24 24z" fill="#ccfbf1"/></svg>',
)}`;

const meta = {
	title: "UI/Avatar",
	component: Avatar,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
	args: {
		children: (
			<>
				<AvatarImage src={PHOTO} alt="Dana Whitfield" />
				<AvatarFallback>DW</AvatarFallback>
			</>
		),
	},
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithImage: Story = {};

export const Fallback: Story = {
	args: { children: <AvatarFallback className="text-xs">DW</AvatarFallback> },
};

export const BrokenImage: Story = {
	args: {
		children: (
			<>
				<AvatarImage src="data:image/png;base64," alt="Priya Raman" />
				<AvatarFallback className="text-xs">PR</AvatarFallback>
			</>
		),
	},
};

export const Sizes: Story = {
	render: () => (
		<div className="flex items-center gap-4">
			<Avatar className="size-5">
				<AvatarFallback className="text-[9px]">DW</AvatarFallback>
			</Avatar>
			<Avatar className="size-6">
				<AvatarFallback className="text-[10px]">DW</AvatarFallback>
			</Avatar>
			<Avatar>
				<AvatarFallback className="text-xs">DW</AvatarFallback>
			</Avatar>
			<Avatar className="size-10">
				<AvatarFallback className="text-sm">DW</AvatarFallback>
			</Avatar>
			<Avatar className="size-14">
				<AvatarFallback>DW</AvatarFallback>
			</Avatar>
		</div>
	),
};

export const SquareOrganization: Story = {
	args: {
		className: "rounded-md",
		children: (
			<AvatarFallback className="bg-primary text-primary-foreground rounded-md text-xs font-semibold">
				NL
			</AvatarFallback>
		),
	},
};

export const Stack: Story = {
	render: () => (
		<div className="flex -space-x-2">
			<Avatar className="ring-background ring-2">
				<AvatarImage src={PHOTO} alt="Dana Whitfield" />
				<AvatarFallback>DW</AvatarFallback>
			</Avatar>
			{["PR", "MK", "+4"].map((initials) => (
				<Avatar key={initials} className="ring-background ring-2">
					<AvatarFallback className="text-xs">{initials}</AvatarFallback>
				</Avatar>
			))}
		</div>
	),
};
