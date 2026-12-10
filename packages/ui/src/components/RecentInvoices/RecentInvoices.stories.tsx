import type { Meta, StoryObj } from "@storybook/react-vite";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { INVOICES, LONGEST_UNPAID } from "./fixtures";
import { RecentInvoices } from "./RecentInvoices";

const meta = {
	title: "Billing/Recent invoices",
	component: RecentInvoices,
	decorators: [withSettingsShell],
	args: { invoices: INVOICES, onOpen: () => undefined },
} satisfies Meta<typeof RecentInvoices>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithUnpaid: Story = {};
export const AllPaid: Story = { args: { invoices: INVOICES.slice(1) } };

/** The row width at the desktop window's minimum size. */
export const DesktopMinimumWidth: Story = {
	args: { invoices: LONGEST_UNPAID },
	decorators: [
		(Story) => (
			<div style={{ width: 316 }}>
				<Story />
			</div>
		),
	],
};
