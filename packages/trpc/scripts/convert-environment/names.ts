export type ScratchRole = "src" | "chk" | "base" | "new";

const SCRATCH = /^conv-[0-9a-f]{8}-[0-9a-z]{6}-[a-z0-9-]+$/;

export function newRunId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(6));
	return Array.from(bytes, (byte) => (byte % 36).toString(36)).join("");
}

export function scratchBox(
	environmentId: string,
	runId: string,
	role: ScratchRole,
): string {
	return `conv-${environmentId.slice(0, 8)}-${runId}-${role}`;
}

/** The drive a test run converts onto; `chk` is the fork the check box boots from. */
export function scratchDrive(
	environmentId: string,
	runId: string,
	region: string,
	role?: "chk",
): string {
	return `conv-${environmentId.slice(0, 8)}-${runId}-${role ? `${role}-` : ""}${region}`;
}

export function isSweepable(
	name: string,
	createdAt: Date,
	now: Date,
	minAgeMs: number,
): boolean {
	return SCRATCH.test(name) && now.getTime() - createdAt.getTime() >= minAgeMs;
}
