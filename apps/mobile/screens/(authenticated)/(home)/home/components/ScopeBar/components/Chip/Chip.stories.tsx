import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { PERSON_PHOTO } from "@/.rnstorybook/fixtures/images";
import { UserAvatar } from "@/screens/(authenticated)/settings/components/UserAvatar";
import { Chip } from "./Chip";

const meta = {
	title: "home/Chip",
	component: Chip,
	args: { label: "Kiet's MacBook Pro", onPress: action("open scope") },
} satisfies Meta<typeof Chip>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithLeading: Story = {
	args: {
		label: "Maya",
		leading: (
			<UserAvatar
				name="Maya Rivera"
				image={PERSON_PHOTO}
				className="size-4"
				textClassName="text-[7px]"
			/>
		),
	},
};

export const LongLabel: Story = {
	args: { label: "Build server in the Frankfurt office rack" },
};
