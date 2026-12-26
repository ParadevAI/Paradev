import type { Meta, StoryObj } from "@storybook/react-vite";
import { SendingCaption } from "./SendingCaption";

const meta = {
	component: SendingCaption,
	decorators: [
		(Story) => (
			<div className="flex w-80 flex-col">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SendingCaption>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Fades in after 800 ms, so a send that lands at once never shows it. */
export const Default: Story = {};
