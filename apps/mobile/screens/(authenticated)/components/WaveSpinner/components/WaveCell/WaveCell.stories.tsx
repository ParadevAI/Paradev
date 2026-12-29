import type { Meta, StoryObj } from "@storybook/react-native";
import { useEffect } from "react";
import { useSharedValue } from "react-native-reanimated";
import { WaveCell } from "./WaveCell";

function CellAtFrame({ at, diagonal }: { at: number; diagonal: number }) {
	const frame = useSharedValue(at);
	useEffect(() => {
		frame.value = at;
	}, [at, frame]);
	return <WaveCell color="#fafafa" diagonal={diagonal} frame={frame} />;
}

const meta = {
	title: "shared/WaveCell",
	component: CellAtFrame,
	args: { at: 8, diagonal: 0 },
} satisfies Meta<typeof CellAtFrame>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Full: Story = {};

export const FadingIn: Story = { args: { at: 1 } };
