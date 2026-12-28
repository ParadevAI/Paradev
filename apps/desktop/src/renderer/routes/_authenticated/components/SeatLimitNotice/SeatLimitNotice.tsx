import { Plural } from "@lingui/react/macro";
import { PlanLimitNotice } from "renderer/components/PlanLimitNotice";

interface SeatLimitNoticeProps {
	limit: number;
	/** The limit belongs to the plan the organization is switching to. */
	scheduled: boolean;
	onLeave?: () => void;
}

export function SeatLimitNotice({
	limit,
	scheduled,
	onLeave,
}: SeatLimitNoticeProps) {
	return (
		<PlanLimitNotice onLeave={onLeave}>
			{scheduled ? (
				<Plural
					value={limit}
					one="Your next plan allows # member."
					other="Your next plan allows # members."
				/>
			) : (
				<Plural
					value={limit}
					one="Your plan allows # member."
					other="Your plan allows # members."
				/>
			)}
		</PlanLimitNotice>
	);
}
