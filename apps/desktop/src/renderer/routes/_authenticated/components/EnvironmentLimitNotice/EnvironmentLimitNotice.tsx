import { Plural, Trans } from "@lingui/react/macro";
import { PlanLimitNotice } from "renderer/components/PlanLimitNotice";

interface EnvironmentLimitNoticeProps {
	used: number;
	limit: number;
	onLeave?: () => void;
}

export function EnvironmentLimitNotice({
	used,
	limit,
	onLeave,
}: EnvironmentLimitNoticeProps) {
	return (
		<PlanLimitNotice onLeave={onLeave}>
			{limit === 0 ? (
				<Trans>Your plan does not include cloud environments.</Trans>
			) : used > limit ? (
				<Plural
					value={limit}
					one={`Your plan includes # environment. The ${used} you have keep working, but you can't add more.`}
					other={`Your plan includes # environments. The ${used} you have keep working, but you can't add more.`}
				/>
			) : (
				<Plural
					value={limit}
					one="Your plan includes # environment. Archive it to make room."
					other="Your plan includes # environments. Archive one to make room."
				/>
			)}
		</PlanLimitNotice>
	);
}
