"use client";

import { useLingui } from "@lingui/react/macro";
import { DateRangePicker } from "../../../DateRangePicker";
import type { CloudPeriod, CloudRange } from "../../types";
import { addDays, billingDate } from "../../utils/billingDay";
import { periodParam, rangeParam } from "../../utils/periodParam";

interface PeriodPickerProps {
	/** Newest first. */
	periods: CloudPeriod[];
	/** Undefined for the last 30 days of an organization with no billing periods. */
	period: CloudPeriod | CloudRange | undefined;
	/** The billing day the page counts as today. */
	today?: string;
	/** Undefined is the newest period. */
	onChange: (period: string | undefined) => void;
}

const daysOf = (window: { start: Date; end: Date }) => ({
	from: billingDate(window.start),
	to: billingDate(new Date(window.end.getTime() - 1)),
});

/** The pages' one period control, at the top right of every page header. */
export function PeriodPicker({
	periods,
	period,
	today = billingDate(new Date()),
	onChange,
}: PeriodPickerProps) {
	const { t } = useLingui();
	const lastDays = (count: number) => ({
		from: addDays(today, 1 - count),
		to: today,
	});
	const billed = [
		t({ message: "Current period" }),
		t({ message: "Previous period" }),
	].flatMap((label, index) => {
		const item = periods[index];
		return item ? [{ key: item.id, label, ...daysOf(item) }] : [];
	});
	const recent = [
		{ key: "last7", label: t({ message: "Last 7 days" }), ...lastDays(7) },
		{ key: "last30", label: t({ message: "Last 30 days" }), ...lastDays(30) },
		{ key: "last90", label: t({ message: "Last 90 days" }), ...lastDays(90) },
	];
	const days = period ? daysOf(period) : lastDays(30);
	const preset =
		period && !("kind" in period)
			? billed.find((item) => item.key === period.id)
			: recent.find((item) => item.from === days.from && item.to === days.to);
	const oldest = periods.at(-1);
	const earliest = lastDays(90).from;

	return (
		<DateRangePicker
			data={{
				value: { ...days, preset: preset?.key ?? null },
				bounds: {
					earliest:
						oldest && daysOf(oldest).from < earliest
							? daysOf(oldest).from
							: earliest,
					latest: today,
				},
			}}
			groups={billed.length ? [billed, recent] : [recent]}
			onChange={({ from, to, preset: key }) => {
				const chosen = periods.find((item) => item.id === key);
				onChange(chosen ? periodParam(periods, chosen) : rangeParam(from, to));
			}}
		/>
	);
}
