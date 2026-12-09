import type { Meta, StoryObj } from "@storybook/react-native";
import { ArrowDownWideNarrow } from "lucide-react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { Icon } from "@/components/ui/icon";
import { CloudIcon } from "@/screens/(authenticated)/components/CloudIcon";
import { HostStatusDot } from "@/screens/(authenticated)/components/HostStatusDot";
import { ListRowValue } from "@/screens/(authenticated)/components/ListRowValue";
import { SheetRow } from "./SheetRow";

const meta = {
	title: "home/SheetRow",
	component: SheetRow,
	parameters: { fullBleed: true },
	args: {
		label: "Kiet's MacBook Pro",
		onPress: action("press"),
	},
} satisfies Meta<typeof SheetRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithSubtitle: Story = {
	args: {
		icon: <HostStatusDot isOnline={false} />,
		subtitle: "Offline, seen 3 hours ago",
	},
};

export const Checked: Story = {
	args: { icon: <HostStatusDot isOnline />, checked: true },
};

export const Unchecked: Story = {
	args: { icon: <HostStatusDot isOnline />, checked: false },
};

/** A row that opens another sheet: its value and a chevron trail it. */
export const WithValue: Story = {
	args: {
		label: "Sort",
		icon: (
			<Icon as={ArrowDownWideNarrow} className="text-muted-foreground size-5" />
		),
		trailing: <ListRowValue value="Recent" />,
	},
};

/** No press handler: the row is read-only. */
export const ReadOnly: Story = {
	args: { onPress: undefined, isLast: true },
};

export const LongLabel: Story = {
	args: {
		label: "build-server-04.eu-central.internal.example.com",
		subtitle: "Shared by the platform team, 214 workspaces",
		icon: <HostStatusDot isOnline />,
		checked: true,
	},
};

/** A pick-one list, as the scope sheet shows it. */
export const PickOneList: Story = {
	render: () => (
		<View>
			<SheetRow
				icon={<HostStatusDot isOnline />}
				label="Kiet's MacBook Pro"
				subtitle="12 workspaces"
				checked
				onPress={action("pick host")}
			/>
			<SheetRow
				icon={<HostStatusDot isOnline={false} />}
				label="Office Mac mini"
				subtitle="Offline, seen yesterday"
				checked={false}
				onPress={action("pick host")}
			/>
			<SheetRow
				icon={
					<Icon
						as={CloudIcon}
						className="text-muted-foreground size-4"
						strokeWidth={2}
					/>
				}
				label="Cloud"
				subtitle="5 workspaces"
				checked={false}
				onPress={action("pick cloud")}
				isLast
			/>
		</View>
	),
};
