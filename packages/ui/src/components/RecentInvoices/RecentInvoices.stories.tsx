import type { Meta, StoryObj } from "@storybook/react-vite";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { INVOICES } from "./fixtures";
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
