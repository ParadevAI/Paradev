import type { Meta, StoryObj } from "@storybook/react-native";
import { Lock, UserPlus, Users } from "lucide-react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { ValueMenu } from "../../../components/ValueMenu";
import { DIEGO, PAGE_ROLES } from "../../../fixtures";
import { SuggestionRow } from "./SuggestionRow";

const meta = {
	title: "shared/SuggestionRow",
	component: SuggestionRow,
	parameters: { fullBleed: true },
	args: {
		person: DIEGO,
		title: DIEGO.name,
		detail: DIEGO.email,
		selected: false,
		onPress: action("press"),
	},
	render: (args) => (
		<View className="px-4">
			<SuggestionRow {...args} />
		</View>
	),
} satisfies Meta<typeof SuggestionRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Person: Story = {};

/** A pick shows its role menu before the filled tick. */
export const Selected: Story = {
	args: {
		selected: true,
		accessory: (
			<ValueMenu
				label="Can view"
				a11yLabel="Access for this person"
				size={14}
				chevron="upDown"
				items={PAGE_ROLES.map((role) => ({
					key: role.id,
					label: role.label,
					checked: role.id === "view",
					onSelect: action(role.id),
				}))}
			/>
		),
	},
};

export const HasAccess: Story = {
	args: { selected: undefined, trailing: "Has access", disabled: true },
};

export const Team: Story = {
	args: {
		person: undefined,
		icon: Users,
		title: "Platform",
		detail: "6 people",
	},
};

export const InviteByEmail: Story = {
	args: {
		person: undefined,
		icon: UserPlus,
		dashed: true,
		title: "priya.raman@contractor.io",
		detail: "Gets an invite to join Northwind",
	},
};

export const InvalidEmail: Story = {
	args: {
		person: undefined,
		icon: UserPlus,
		dashed: true,
		title: "priya.raman@",
		detail: undefined,
		selected: undefined,
		error: "Enter a full email address",
	},
};

/** Only admins can invite people from outside the organization. */
export const AdminsOnly: Story = {
	args: {
		person: undefined,
		icon: Lock,
		title: "Invite to Northwind",
		detail: "Only Northwind admins can invite new people",
		selected: undefined,
		disabled: true,
		onPress: undefined,
	},
};
