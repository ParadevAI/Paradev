import type { Meta, StoryObj } from "@storybook/react-vite";
import { CloudUsagePage } from "./CloudUsagePage";
import {
	noPeriodsArgs,
	oneDayArgs,
	overviewArgs,
	query,
	rangeArgs,
	STORY_TODAY,
	StoryLink,
	unpricedArgs,
	withSettingsShell,
} from "./fixtures";
import type { CloudUsage } from "./types";

const meta = {
	title: "Cloud usage/Overview",
	component: CloudUsagePage,
	decorators: [withSettingsShell],
	args: {
		Link: StoryLink,
		isAdmin: true,
		navigate: () => undefined,
		today: STORY_TODAY,
		...overviewArgs("northwind"),
	},
} satisfies Meta<typeof CloudUsagePage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Northwind Labs, as in the design: seats, a used-up free credit and extra usage under its cap. */
export const Owner: Story = {};
/** Birchwood Health, as in the design: on a trial, seats only, under its allowance. */
export const Trial: Story = { args: overviewArgs("trial") };
/** Acme Robotics, as in the design: a bought pack not drawn yet. */
export const Prepaid: Story = { args: overviewArgs("prepaid") };
export const LimitReached: Story = { args: overviewArgs("limitReached") };
export const NotRead: Story = { args: overviewArgs("notRead") };
export const Unbilled: Story = { args: overviewArgs("unbilled") };
export const PastPeriod: Story = {
	args: overviewArgs("northwind", { back: 1 }),
};
export const Empty: Story = { args: overviewArgs("northwind", { back: 5 }) };
/** Three days: only the dollars used in them, with no allowance. */
export const CustomRange: Story = { args: rangeArgs.overview };
export const OneDay: Story = { args: oneDayArgs };
export const NoPeriods: Story = { args: noPeriodsArgs() };
/** A plan with unlimited GB-minutes: Autumn allows it no price, so usage reads in GB-hours. */
export const Unlimited: Story = { args: unpricedArgs(true) };
/** A plan that is not unlimited but has no rate: a billing fault, shown as a failed load. */
export const NoRate: Story = { args: unpricedArgs(false) };
export const Loading: Story = { args: { byDay: query<CloudUsage>(undefined) } };
export const LoadError: Story = {
	args: { byDay: query<CloudUsage>(undefined, true) },
};
export const Member: Story = {
	args: { isAdmin: false, ...overviewArgs("northwind", { member: true }) },
};
export const LongNames: Story = {
	args: overviewArgs("northwind", { long: true }),
};
