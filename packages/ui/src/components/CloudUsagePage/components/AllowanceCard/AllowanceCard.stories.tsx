import { Trans } from "@lingui/react/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { PageLink } from "../../../PageLink";
import {
	cardArgs,
	largeOverageCardArgs,
	lastThirtyDaysCardArgs,
	StoryLink,
	smallOverageCardArgs,
	stoppedOverageCardArgs,
	tinyUsageCardArgs,
	withSettingsShell,
} from "../../fixtures";
import { AllowanceCard } from "./AllowanceCard";

const meta = {
	title: "Cloud usage/Allowance card",
	component: AllowanceCard,
	decorators: [withSettingsShell],
	args: {
		...cardArgs("northwind"),
		billing: (
			<PageLink>
				<StoryLink to={{ view: "billing" }}>
					<Trans>Billing</Trans>
				</StoryLink>
			</PageLink>
		),
	},
} satisfies Meta<typeof AllowanceCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Northwind: Story = {};
export const Trial: Story = { args: cardArgs("trial") };
/** Under a cent of usage: "<$0.01", not "$0.00". */
export const TinyUsage: Story = { args: tinyUsageCardArgs() };
/** No GB-hour rate: the card shows the metered usage only. */
export const NoRate: Story = {
	args: { ...cardArgs("northwind"), ratePerGbHour: null },
};
export const Prepaid: Story = { args: cardArgs("prepaid") };
/** Unlimited GB-minutes: the included row has no total and the card no bar. */
export const Unlimited: Story = { args: cardArgs("unlimited") };
export const UnlimitedBought: Story = { args: cardArgs("unlimitedBought") };
export const LimitReached: Story = { args: cardArgs("limitReached") };
export const ToppedUp: Story = { args: cardArgs("toppedUp") };
export const FreeCredit: Story = { args: cardArgs("freeCredit") };
export const ContractOver: Story = { args: cardArgs("contractOver") };
export const NotRead: Story = { args: cardArgs("notRead") };
export const Unbilled: Story = { args: cardArgs("unbilled") };
export const PastPeriod: Story = { args: cardArgs("northwind", 1) };
export const LastThirtyDays: Story = { args: lastThirtyDaysCardArgs() };
/** Packs bought in the period: each purchase restarts billing's count on the carried pack. */
export const PacksBought: Story = { args: cardArgs("reattached") };
/** A monthly row raised by hand above its grant: the period's usage only. */
export const RaisedByHand: Story = { args: cardArgs("raisedByHand") };
/** Overage off, but billing put usage on the priced row: nothing shown over. */
export const OverageOffBilled: Story = { args: cardArgs("overageOffBilled") };
/** Just past the allowance: $18 over. */
export const OverageSmall: Story = { args: smallOverageCardArgs };
/** Overage several times the allowance: $1,800 over $540. */
export const OverageLarge: Story = { args: largeOverageCardArgs };
/** Overage stopped where billing stopped it: $1,620. */
export const OverageStopped: Story = { args: stoppedOverageCardArgs };
