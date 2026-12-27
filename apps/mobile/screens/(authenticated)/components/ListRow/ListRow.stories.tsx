import Ionicons from "@expo/vector-icons/Ionicons";
import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { THEME } from "@/lib/theme";
import { HostStatusDot } from "../HostStatusDot";
import { ListRowCheck } from "../ListRowCheck";
import { ListRowValue } from "../ListRowValue";
import { ListRow } from "./ListRow";

const meta = {
	title: "shared/ListRow",
	component: ListRow,
	parameters: { fullBleed: true },
	args: { label: "Language", onPress: action("press"), isLast: true },
	render: (args) => (
		<View className="px-4">
			<ListRow {...args} />
		</View>
	),
} satisfies Meta<typeof ListRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
	args: { trailing: <ListRowValue value="English" /> },
};

export const WithIcon: Story = {
	args: {
		label: "Notifications",
		icon: (
			<Ionicons
				name="notifications-outline"
				size={20}
				color={THEME.dark.foreground}
			/>
		),
		trailing: <ListRowValue value="On" />,
	},
};

export const WithSubtitle: Story = {
	args: {
		label: "kiets-macbook-pro",
		subtitle: "macOS · host-service 1.21.0",
		icon: <HostStatusDot isOnline />,
		trailing: <ListRowValue value="Online" chevron={false} />,
	},
};

export const LongSubtitle: Story = {
	args: {
		label: "Delete account",
		subtitle:
			"Your account is deactivated right away and deleted for good after 30 days. Sign in again before then to restore it.",
		subtitleLines: 3,
	},
};

export const Destructive: Story = {
	args: { label: "Log out", destructive: true },
};

export const Selected: Story = {
	args: { label: "Español", trailing: <ListRowCheck visible /> },
};

/** Without onPress the row is plain text. */
export const ReadOnly: Story = {
	args: {
		label: "Version",
		onPress: undefined,
		trailing: <ListRowValue value="1.21.0 (482)" chevron={false} />,
	},
};

/** Rows draw a hairline between them; the last row has none. */
export const Group: Story = {
	render: () => (
		<View className="px-4">
			<ListRow
				label="English"
				trailing={<ListRowCheck visible />}
				onPress={action("en")}
			/>
			<ListRow
				label="Español"
				trailing={<ListRowCheck visible={false} />}
				onPress={action("es")}
			/>
			<ListRow
				label="日本語"
				trailing={<ListRowCheck visible={false} />}
				onPress={action("ja")}
				isLast
			/>
		</View>
	),
};
