import type { Meta, StoryObj } from "@storybook/react-vite";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { BillingDetails } from "./BillingDetails";
import {
	BILLING_DETAILS,
	BILLING_DETAILS_EMPTY,
	CARD_BRAND_ICONS,
	withCard,
} from "./fixtures";

const meta = {
	title: "Billing/Billing details",
	component: BillingDetails,
	decorators: [withSettingsShell],
	args: {
		details: BILLING_DETAILS,
		onEdit: () => undefined,
		isOpeningPortal: false,
		linkIconSrc: "",
		cardBrandIconSrcs: CARD_BRAND_ICONS,
	},
} satisfies Meta<typeof BillingDetails>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Card: Story = {};
export const Mastercard: Story = {
	args: { details: withCard("mastercard", "4444") },
};
export const Amex: Story = { args: { details: withCard("amex", "0005") } };
export const UnknownBrand: Story = {
	args: { details: withCard("unknown", "1234") },
};
export const NothingOnFile: Story = {
	args: { details: BILLING_DETAILS_EMPTY },
};
