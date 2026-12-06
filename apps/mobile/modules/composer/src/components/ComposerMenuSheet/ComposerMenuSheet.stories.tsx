import type { Meta, StoryObj } from "@storybook/react-native";
import { ClipboardList, Copy, Hand, Pencil, X } from "lucide-react-native";
import { type ComponentProps, useState } from "react";
import { action } from "storybook/actions";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { ComposerMenuSheet, type ComposerMenuSheetItem } from "./index";

const SESSION_ITEMS: ComposerMenuSheetItem[] = [
	{ id: "rename", label: "Rename", icon: Pencil },
	{ id: "copyId", label: "Copy ID", icon: Copy },
	{ id: "close", label: "Close session", icon: X, destructive: true },
];

function OpenSheet(props: ComponentProps<typeof ComposerMenuSheet>) {
	const [visible, setVisible] = useState(props.visible);
	return (
		<>
			<Button variant="outline" onPress={() => setVisible(true)}>
				<Text>Open menu</Text>
			</Button>
			<ComposerMenuSheet
				{...props}
				visible={visible}
				onClose={() => {
					setVisible(false);
					props.onClose();
				}}
			/>
		</>
	);
}

const meta = {
	title: "modules/ComposerMenuSheet",
	component: ComposerMenuSheet,
	args: {
		visible: true,
		items: SESSION_ITEMS,
		onSelect: action("select"),
		onClose: action("close"),
	},
	render: (args) => <OpenSheet {...args} />,
} satisfies Meta<typeof ComposerMenuSheet>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The session tab's press-and-hold menu. */
export const SessionActions: Story = {};

/** The permission mode picker: the current mode carries a check. */
export const Checked: Story = {
	args: {
		items: [
			{ id: "default", label: "Ask before edits", icon: Hand, checked: true },
			{ id: "acceptEdits", label: "Accept edits", icon: Pencil },
			{ id: "plan", label: "Plan mode", icon: ClipboardList },
		],
	},
};
