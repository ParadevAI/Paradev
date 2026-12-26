import type { Meta, StoryObj } from "@storybook/react-vite";
import { AspectRatio } from "./aspect-ratio";

const PREVIEW_IMAGE = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#1f2937"/><rect x="16" y="16" width="72" height="148" rx="6" fill="#374151"/><rect x="100" y="16" width="204" height="96" rx="6" fill="#4b5563"/><rect x="100" y="124" width="204" height="40" rx="6" fill="#374151"/></svg>',
)}`;

function Frame({ label }: { label: string }) {
	return (
		<div className="bg-muted text-muted-foreground flex size-full items-center justify-center rounded-md border text-sm">
			{label}
		</div>
	);
}

const meta = {
	title: "UI/AspectRatio",
	component: AspectRatio,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<div className="w-80">
					<Story />
				</div>
			</div>
		),
	],
	args: { ratio: 16 / 9, children: <Frame label="16 : 9 browser preview" /> },
} satisfies Meta<typeof AspectRatio>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Widescreen: Story = {};

export const Square: Story = {
	args: { ratio: 1, children: <Frame label="1 : 1 project icon" /> },
};

export const Portrait: Story = {
	args: { ratio: 9 / 16, children: <Frame label="9 : 16 mobile preview" /> },
};

export const CroppedImage: Story = {
	args: {
		ratio: 4 / 3,
		children: (
			<img
				src={PREVIEW_IMAGE}
				alt="Workspace screenshot"
				className="size-full rounded-md object-cover"
			/>
		),
	},
};
