import Ionicons from "@expo/vector-icons/Ionicons";
import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import { SettingsSection } from "./SettingsSection";

function Chevron() {
	const theme = useTheme();
	return (
		<Ionicons name="chevron-forward" size={18} color={theme.mutedForeground} />
	);
}

function RowIcon({ name }: { name: keyof typeof Ionicons.glyphMap }) {
	const theme = useTheme();
	return <Ionicons name={name} size={20} color={theme.mutedForeground} />;
}

const meta = {
	title: "settings/SettingsSection",
	component: SettingsSection,
	parameters: { fullBleed: true },
	args: { label: "Organization", children: null },
	render: ({ label }) => (
		<View className="px-6">
			<SettingsSection label={label}>
				<ListRow
					icon={<RowIcon name="people-outline" />}
					label="Organization"
					trailing={<Text className="text-muted-foreground">Paradev</Text>}
					onPress={action("open organization")}
				/>
				<ListRow
					icon={<RowIcon name="document-text-outline" />}
					label="Pages"
					trailing={<Chevron />}
					onPress={action("open pages")}
				/>
				<ListRow
					icon={<RowIcon name="desktop-outline" />}
					label="Hosts"
					trailing={<Chevron />}
					onPress={action("open hosts")}
					isLast
				/>
			</SettingsSection>
		</View>
	),
} satisfies Meta<typeof SettingsSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
