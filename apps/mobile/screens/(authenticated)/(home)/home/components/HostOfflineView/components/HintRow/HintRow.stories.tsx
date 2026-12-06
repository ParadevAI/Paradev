import type { Meta, StoryObj } from "@storybook/react-native";
import { BRAND } from "@superset/shared/brand";
import { Moon, Power, ToggleLeft } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { StepNumber } from "../HostSetupPendingView/components/StepNumber";
import { HintRow } from "./HintRow";

const meta = {
	title: "home/HintRow",
	component: HintRow,
	args: {
		leading: <Icon as={Moon} className="text-muted-foreground size-4" />,
		children: "It may be asleep",
	},
	decorators: [
		(Story) => (
			<View className="border-border bg-card w-full max-w-md rounded-2xl border px-4">
				<Story />
			</View>
		),
	],
} satisfies Meta<typeof HintRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The offline host's three reasons, as the card shows them. */
export const OfflineReasons: Story = {
	render: () => (
		<>
			<HintRow
				leading={<Icon as={Moon} className="text-muted-foreground size-4" />}
			>
				It may be asleep
			</HintRow>
			<HintRow
				leading={<Icon as={Power} className="text-muted-foreground size-4" />}
			>
				{BRAND.NAME} may be closed
			</HintRow>
			<HintRow
				leading={
					<Icon as={ToggleLeft} className="text-muted-foreground size-4" />
				}
				isLast
			>
				Remote Access may be off
			</HintRow>
		</>
	),
};

/** Numbered setup steps, as the "One step left" card shows them. */
export const SetupSteps: Story = {
	render: () => (
		<>
			<HintRow leading={<StepNumber step={1} />}>
				Open {BRAND.NAME} on that computer
			</HintRow>
			<HintRow leading={<StepNumber step={2} />}>
				Go to Settings, then Remote Access
			</HintRow>
			<HintRow leading={<StepNumber step={3} />} isLast>
				Turn on “Allow remote access to this device via relay”
			</HintRow>
		</>
	),
};
