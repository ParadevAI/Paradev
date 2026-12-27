import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import type { MemberRowData } from "./components/MemberRow";
import { MembersTable } from "./MembersTable";

function member(
	index: number,
	name: string,
	email: string,
	role: MemberRowData["role"] = "member",
): MemberRowData {
	return {
		usersHostsId: `user-${index}:host-1`,
		userId: `user-${index}`,
		role,
		name,
		email,
	};
}

const TYPICAL = [
	member(1, "Maya Lindqvist", "maya@paradev.dev", "owner"),
	member(2, "Jonas Weber", "jonas@paradev.dev"),
];

const LONG_EMAIL =
	"alexandria.konstantinopoulou-vandenberghe@engineering.platform.paradev-enterprise.example.com";
const LONG_NAME =
	"Alexandria Konstantinopoulou-Vandenberghe de la Fuente y Montenegro";

const meta = {
	component: MembersTable,
	args: {
		members: TYPICAL,
		isOwner: true,
		onSetRole: fn(),
		onRemove: fn(),
	},
	decorators: [
		(Story) => (
			<div className="max-w-4xl">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof MembersTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OwnerView: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Remove Jonas Weber" }),
		);
		await expect(args.onRemove).toHaveBeenCalledWith(TYPICAL[1]);
	},
};

export const MemberView: Story = {
	args: { isOwner: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("button", { name: /^Remove/ })).toBeNull();
		await expect(canvas.queryByRole("combobox")).toBeNull();
	},
};

export const Empty: Story = {
	args: { members: [] },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("No members yet."),
		).toBeVisible();
	},
};

export const LongNamesNarrow: Story = {
	args: {
		members: [
			member(1, LONG_NAME, LONG_EMAIL, "owner"),
			...Array.from({ length: 14 }, (_, index) =>
				member(
					index + 2,
					`Teammate ${index + 2}`,
					`teammate-${index + 2}@paradev.dev`,
				),
			),
		],
	},
	decorators: [
		(Story) => (
			<div className="w-[480px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const table = canvas.getByText(LONG_EMAIL).closest("table");
		if (!table?.parentElement) throw new Error("Expected the table");
		await expect(table.parentElement.scrollWidth).toBeLessThanOrEqual(
			table.parentElement.clientWidth,
		);
		await expect(
			canvas.getByRole("button", { name: `Remove ${LONG_NAME}` }),
		).toBeVisible();
	},
};
