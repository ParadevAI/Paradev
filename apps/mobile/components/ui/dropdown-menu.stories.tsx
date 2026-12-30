import type { Meta, StoryObj } from "@storybook/react-native";
import * as React from "react";
import { action } from "storybook/actions";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Text } from "@/components/ui/text";

function OpenDropdownMenu({ children }: { children: React.ReactNode }) {
	const triggerRef =
		React.useRef<React.ComponentRef<typeof DropdownMenuTrigger>>(null);
	React.useEffect(() => triggerRef.current?.open(), []);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger ref={triggerRef} asChild>
				<Button variant="outline">
					<Text>Open menu</Text>
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent className="w-56">{children}</DropdownMenuContent>
		</DropdownMenu>
	);
}

const meta = {
	title: "ui/DropdownMenu",
	component: DropdownMenu,
	render: () => (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="outline">
					<Text>Open menu</Text>
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent className="w-48">
				<DropdownMenuLabel>
					<Text>My Account</Text>
				</DropdownMenuLabel>
				<DropdownMenuSeparator />
				<DropdownMenuItem>
					<Text>Profile</Text>
				</DropdownMenuItem>
				<DropdownMenuItem>
					<Text>Billing</Text>
				</DropdownMenuItem>
				<DropdownMenuItem variant="destructive">
					<Text>Log out</Text>
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	),
} satisfies Meta<typeof DropdownMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Open: Story = {
	render: () => (
		<OpenDropdownMenu>
			<DropdownMenuLabel>backend</DropdownMenuLabel>
			<DropdownMenuItem>
				<Text>Rename group</Text>
			</DropdownMenuItem>
			<DropdownMenuSeparator />
			<DropdownMenuItem variant="destructive">
				<Text>Delete group</Text>
			</DropdownMenuItem>
		</OpenDropdownMenu>
	),
};

export const OpenWithCheckedItem: Story = {
	render: () => (
		<OpenDropdownMenu>
			<DropdownMenuCheckboxItem checked onCheckedChange={action("can view")}>
				<Text>Can view</Text>
			</DropdownMenuCheckboxItem>
			<DropdownMenuCheckboxItem
				checked={false}
				onCheckedChange={action("can edit")}
			>
				<Text>Can edit</Text>
			</DropdownMenuCheckboxItem>
		</OpenDropdownMenu>
	),
};
