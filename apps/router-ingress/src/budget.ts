/** Below Vercel's ~21 MB Function request body limit, with room for headers. */
export const BODY_BUDGET_BYTES = 16_000_000;

/** Fixed steps keep the dropped images, and so the cached prompt prefix, the same between turns. */
const DROP_STEP_BYTES = 8_000_000;

export function bytesToDrop(length: number): number {
	return (
		Math.ceil((length - BODY_BUDGET_BYTES) / DROP_STEP_BYTES) * DROP_STEP_BYTES
	);
}
