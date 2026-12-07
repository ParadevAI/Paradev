import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { PersonAvatar } from "../PersonAvatar";
import { PersonHoverCard } from "./PersonHoverCard";

const person = { id: "user-kiet", name: "Kiet Ho", image: null };

const meta = {
	component: PersonHoverCard,
	args: {
		channelId: "channel-general",
		person,
		isSelf: false,
		children: null,
	},
} satisfies Meta<typeof PersonHoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AvatarWithoutPhoto: Story = {
	args: {
		label: person.name,
		children: (
			<PersonAvatar name={person.name} image={null} className="size-9" />
		),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button"),
		).toHaveAccessibleName("Kiet Ho");
	},
};

export const Name: Story = {
	args: {
		children: <span className="font-bold hover:underline">{person.name}</span>,
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button"),
		).toHaveAccessibleName("Kiet Ho");
	},
};
