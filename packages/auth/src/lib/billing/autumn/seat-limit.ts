import { APIError } from "better-auth/api";

export const SEAT_LIMIT_REACHED = "SEAT_LIMIT_REACHED";

export interface SeatCaps {
	seatLimit: number | null;
	scheduledSeatLimit: number | null;
}

export function seatLimitRefusal(
	{ seatLimit, scheduledSeatLimit }: SeatCaps,
	occupied: number,
): string | null {
	if (
		scheduledSeatLimit !== null &&
		(seatLimit === null || scheduledSeatLimit < seatLimit)
	) {
		return occupied < scheduledSeatLimit
			? null
			: `Your organization is switching to a plan that allows up to ${scheduledSeatLimit} members. Keep your current plan to add more.`;
	}
	if (seatLimit === null || occupied < seatLimit) return null;
	return `Your plan allows up to ${seatLimit} members. Upgrade to Team to add more.`;
}

export function assertSeatAvailable(caps: SeatCaps, occupied: number): void {
	const refusal = seatLimitRefusal(caps, occupied);
	if (refusal) {
		throw new APIError("FORBIDDEN", {
			message: refusal,
			code: SEAT_LIMIT_REACHED,
		});
	}
}

export function planSeatRefusal(
	limit: number | null,
	members: number,
): string | null {
	if (limit === null || members <= limit) return null;
	return `This plan allows up to ${limit} members and your organization has ${members}. Remove members or choose Team.`;
}
