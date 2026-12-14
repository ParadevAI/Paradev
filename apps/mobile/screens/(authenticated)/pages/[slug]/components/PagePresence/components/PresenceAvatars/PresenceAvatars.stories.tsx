import type { Meta, StoryObj } from "@storybook/react-native";
import type { PresenceVisitor } from "@superset/shared/page-presence";
import { View } from "react-native";
import { PresenceAvatars } from "./PresenceAvatars";

const SEEN_AT = 1_786_000_000_000;

const person = (userId: string, name: string): PresenceVisitor => ({
	userId,
	name,
	image: null,
	lastSeenAt: SEEN_AT,
	active: true,
});

const PEOPLE = [
	person("user-avi", "Avi Peltz"),
	person("user-kiet", "Kiet Ho"),
	person("user-satya", "Satya Patel"),
	person("user-guest-1", "Guest 1"),
	person("user-guest-2", "Guest 2"),
	person("user-guest-3", "Guest 3"),
];

const meta = {
	title: "pages/PresenceAvatars",
	component: PresenceAvatars,
	parameters: { fullBleed: true },
	args: { people: PEOPLE.slice(0, 2) },
	render: (args) => (
		<View className="bg-muted relative mx-4 h-40 rounded-xl">
			<PresenceAvatars {...args} />
		</View>
	),
} satisfies Meta<typeof PresenceAvatars>;

export default meta;

type Story = StoryObj<typeof meta>;

export const TwoViewers: Story = {};

export const OneViewer: Story = { args: { people: PEOPLE.slice(0, 1) } };

/** Four faces, then a count of the rest. */
export const MoreThanFit: Story = { args: { people: PEOPLE } };
