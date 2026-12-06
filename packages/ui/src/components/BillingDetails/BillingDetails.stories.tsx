import type { Meta, StoryObj } from "@storybook/react-vite";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { BillingDetails } from "./BillingDetails";
import { BILLING_DETAILS, BILLING_DETAILS_EMPTY } from "./fixtures";

const meta = {
	title: "Billing/Billing details",
	component: BillingDetails,
	decorators: [withSettingsShell],
	args: {
		details: BILLING_DETAILS,
		onEdit: () => undefined,
		isOpeningPortal: false,
		linkIconSrc: "",
	},
} satisfies Meta<typeof BillingDetails>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Card: Story = {};
export const NothingOnFile: Story = {
	args: { details: BILLING_DETAILS_EMPTY },
};
