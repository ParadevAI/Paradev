import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	LONG_PATH,
	LONG_SENTENCE,
	LONG_WORD,
} from "../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../../../ToolCallRow/storyChecks";
import { TextContent } from "./TextContent";

const meta = {
	component: TextContent,
	decorators: [paneDecorator],
	args: { text: "Created issue ENG-1042 in the Billing team." },
} satisfies Meta<typeof TextContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};

export const Markdown: Story = {
	args: {
		text: "## Summary\n\n- Moved the job to **nightly**\n- Added a retry for `payment_failed`\n\n```ts\nawait retry(chargeInvoice, { attempts: 3 });\n```",
	},
};

export const Empty: Story = { args: { text: "" } };

export const LongTextNarrow: Story = {
	args: {
		text: `${LONG_SENTENCE}\n\n${LONG_WORD}\n\n\`${LONG_PATH}\`\n\n\`\`\`\n${LONG_PATH}\n\`\`\``,
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
