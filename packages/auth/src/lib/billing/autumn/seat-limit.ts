import { APIError } from "better-auth/api";

export const SEAT_LIMIT_REACHED = "SEAT_LIMIT_REACHED";
export const PLAN_SEAT_LIMIT_EXCEEDED = "PLAN_SEAT_LIMIT_EXCEEDED";

export interface SeatCaps {
	seatLimit: number | null;
	scheduledSeatLimit: number | null;
}

export interface SeatRefusal {
	message: string;
	i18nKey: string;
	i18nParams: Record<string, number>;
}

export function seatLimitRefusal(
	{ seatLimit, scheduledSeatLimit }: SeatCaps,
	occupied: number,
): SeatRefusal | null {
	if (
		scheduledSeatLimit !== null &&
		(seatLimit === null || scheduledSeatLimit < seatLimit)
	) {
		return occupied < scheduledSeatLimit
			? null
			: {
					message: `Your organization is switching to a plan that allows up to ${scheduledSeatLimit} members. Keep your current plan to add more.`,
					i18nKey: "serverError.organization.scheduledSeatLimitReached",
					i18nParams: { limit: scheduledSeatLimit },
				};
	}
	if (seatLimit === null || occupied < seatLimit) return null;
	return {
		message: `Your plan allows up to ${seatLimit} members. Upgrade to Team to add more.`,
		i18nKey: "serverError.organization.seatLimitReached",
		i18nParams: { limit: seatLimit },
	};
}

export function seatRefusalError(
	status: "FORBIDDEN" | "BAD_REQUEST",
	code: string,
	{ message, i18nKey, i18nParams }: SeatRefusal,
): APIError {
	return new APIError(status, {
		message,
		code,
		data: { i18nKey, i18nParams },
	});
}

export function assertSeatAvailable(caps: SeatCaps, occupied: number): void {
	const refusal = seatLimitRefusal(caps, occupied);
	if (refusal) throw seatRefusalError("FORBIDDEN", SEAT_LIMIT_REACHED, refusal);
}

export function planSeatRefusal(
	limit: number | null,
	members: number,
): SeatRefusal | null {
	if (limit === null || members <= limit) return null;
	return {
		message: `This plan allows up to ${limit} members and your organization has ${members}. Remove members or choose Team.`,
		i18nKey: "serverError.billing.planSeatLimitExceeded",
		i18nParams: { limit, members },
	};
}
