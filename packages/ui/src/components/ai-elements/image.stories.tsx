import type { Meta, StoryObj } from "@storybook/react-vite";
import { Image } from "./image";

const DASHBOARD_MOCKUP_SVG =
	"PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0ODAgMjcwIj48cmVjdCB3aWR0aD0iNDgwIiBoZWlnaHQ9IjI3MCIgZmlsbD0iIzBmMTcyYSIvPjxyZWN0IHg9IjI0IiB5PSIyNCIgd2lkdGg9IjEyMCIgaGVpZ2h0PSIyMjIiIHJ4PSI4IiBmaWxsPSIjMWUyOTNiIi8+PHJlY3QgeD0iMTYwIiB5PSIyNCIgd2lkdGg9IjI5NiIgaGVpZ2h0PSI0MCIgcng9IjgiIGZpbGw9IiMxZTI5M2IiLz48cmVjdCB4PSIxNjAiIHk9IjgwIiB3aWR0aD0iMTQwIiBoZWlnaHQ9IjE2NiIgcng9IjgiIGZpbGw9IiMzMzQxNTUiLz48cmVjdCB4PSIzMTYiIHk9IjgwIiB3aWR0aD0iMTQwIiBoZWlnaHQ9IjE2NiIgcng9IjgiIGZpbGw9IiMzMzQxNTUiLz48cGF0aCBkPSJNMTc2IDIyMGwyOC00MCAyNCAyMiAzMi01MiAyNCA3MHoiIGZpbGw9IiMzOGJkZjgiLz48Y2lyY2xlIGN4PSIzODYiIGN5PSIxNjMiIHI9IjQyIiBmaWxsPSJub25lIiBzdHJva2U9IiNmNTllMGIiIHN0cm9rZS13aWR0aD0iMTQiLz48L3N2Zz4=";

const APP_ICON_SVG =
	"PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiByeD0iMTQiIGZpbGw9IiNmNTllMGIiLz48cGF0aCBkPSJNMTggNDRWMjBoMTBsNCAxNCA0LTE0aDEwdjI0aC03VjMwbC00IDE0aC02bC00LTE0djE0eiIgZmlsbD0iIzBmMTcyYSIvPjwvc3ZnPg==";

const meta = {
	title: "AI Elements/Image",
	component: Image,
	args: {
		base64: DASHBOARD_MOCKUP_SVG,
		mediaType: "image/svg+xml",
		uint8Array: new Uint8Array(),
		alt: "Mockup of the usage dashboard with a sidebar, a line chart and a donut chart",
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Image>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const DefaultAltText: Story = {
	args: { alt: undefined },
};

export const SmallSquare: Story = {
	args: {
		base64: APP_ICON_SVG,
		alt: "App icon with the letter M on an amber tile",
		className: "size-24",
	},
};

export const InNarrowColumn: Story = {
	decorators: [
		(Story) => (
			<div className="w-48">
				<Story />
			</div>
		),
	],
};
