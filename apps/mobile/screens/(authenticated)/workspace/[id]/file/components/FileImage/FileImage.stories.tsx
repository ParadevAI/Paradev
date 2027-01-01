import type { Meta, StoryObj } from "@storybook/react-native";
import { FileImage } from "./FileImage";

const BANNER =
	"iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAH0lEQVR4nGNITvsIRHKa1kCEzGbAKYEpBGHjlqCDHQDa/UeBkkPfygAAAABJRU5ErkJggg==";

const meta = {
	title: "workspace/FileImage",
	component: FileImage,
	parameters: { fullBleed: true },
	args: { fileName: "banner.png", base64: BANNER },
} satisfies Meta<typeof FileImage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Shown: Story = {};

export const Damaged: Story = { args: { base64: "bm90IGEgcGljdHVyZQ==" } };
