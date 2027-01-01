import type { Meta, StoryObj } from "@storybook/react-native";
import { useEffect } from "react";
import { SCREENSHOT_IMAGE } from "@/.rnstorybook/fixtures/images";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { ComposerImageViewer, showImage } from "./ComposerImageViewer";

function OpenViewer() {
	useEffect(() => {
		showImage(SCREENSHOT_IMAGE);
	}, []);
	return (
		<Button onPress={() => showImage(SCREENSHOT_IMAGE)}>
			<Text>Open image</Text>
		</Button>
	);
}

const meta = {
	title: "modules/ComposerImageViewer",
	component: ComposerImageViewer,
	render: () => (
		<>
			<ComposerImageViewer />
			<OpenViewer />
		</>
	),
} satisfies Meta<typeof ComposerImageViewer>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Opens on mount; the button opens it again after a close. */
export const Open: Story = {};
