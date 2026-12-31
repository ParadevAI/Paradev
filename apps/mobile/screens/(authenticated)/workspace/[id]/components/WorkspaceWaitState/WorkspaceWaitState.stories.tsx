import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { LoadClockContext } from "../../hooks/useLoadClock";
import { WorkspaceWaitState } from "./WorkspaceWaitState";

const meta = {
	title: "workspace/WorkspaceWaitState",
	component: WorkspaceWaitState,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<LoadClockContext.Provider value={0}>
				<View className="h-[480px] w-full">
					<Story />
				</View>
			</LoadClockContext.Provider>
		),
	],
	args: {},
} satisfies Meta<typeof WorkspaceWaitState>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The open passed the half second that shows nothing. */
export const Session: Story = {};

export const Chat: Story = { args: { label: "Loading chat" } };
