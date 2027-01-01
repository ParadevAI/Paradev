export const BOX_PRESSURE_LEVELS = ["busy", "critical"] as const;
export type BoxPressureLevel = (typeof BOX_PRESSURE_LEVELS)[number];

export const BOX_RESOURCES = ["cpu", "memory"] as const;
export type BoxResource = (typeof BOX_RESOURCES)[number];

/** A box that is fine has no entry. */
export interface BoxPressure {
	level: BoxPressureLevel;
	limitedBy: BoxResource[];
	at: number;
}

/** A box re-reports while under pressure, so a stopped box's entry ages out. */
export const BOX_PRESSURE_HEARTBEAT_MS = 5 * 60_000;
export const BOX_PRESSURE_TTL_MS = 3 * BOX_PRESSURE_HEARTBEAT_MS;

/** A snapshot replaces the whole map; otherwise null clears one entry. */
export interface BoxPressureMessage {
	type: "box-pressure";
	snapshot: boolean;
	workspaces: Record<string, BoxPressure | null>;
}

export interface BoxPressureState {
	workspaces: Record<string, BoxPressure>;
	/** Kept while the box stays critical, forgotten when that ends. */
	dismissed: Record<string, true>;
}

export function applyBoxPressureMessage(
	state: BoxPressureState,
	message: BoxPressureMessage,
): BoxPressureState {
	const workspaces = message.snapshot ? {} : { ...state.workspaces };
	for (const [workspaceId, pressure] of Object.entries(message.workspaces)) {
		if (pressure) workspaces[workspaceId] = pressure;
		else delete workspaces[workspaceId];
	}
	const dismissed = Object.fromEntries(
		Object.entries(state.dismissed).filter(
			([workspaceId]) => workspaces[workspaceId]?.level === "critical",
		),
	);
	return { workspaces, dismissed };
}

function isFiniteNonNegative(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function parseBoxPressure(value: unknown): BoxPressure | null {
	if (typeof value !== "object" || value === null) return null;
	const input = value as Record<string, unknown>;
	if (!(BOX_PRESSURE_LEVELS as readonly unknown[]).includes(input.level)) {
		return null;
	}
	if (
		!Array.isArray(input.limitedBy) ||
		!input.limitedBy.every((resource) =>
			(BOX_RESOURCES as readonly unknown[]).includes(resource),
		) ||
		!isFiniteNonNegative(input.at)
	) {
		return null;
	}
	return {
		level: input.level as BoxPressureLevel,
		limitedBy: [...new Set(input.limitedBy as BoxResource[])],
		at: input.at,
	};
}

export function parseBoxPressureMessage(
	raw: unknown,
): BoxPressureMessage | null {
	if (typeof raw !== "string") return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof parsed !== "object" || parsed === null) return null;
	const message = parsed as Record<string, unknown>;
	if (
		message.type !== "box-pressure" ||
		typeof message.snapshot !== "boolean" ||
		typeof message.workspaces !== "object" ||
		message.workspaces === null
	) {
		return null;
	}
	const workspaces: Record<string, BoxPressure | null> = {};
	for (const [workspaceId, value] of Object.entries(message.workspaces)) {
		if (value === null) {
			workspaces[workspaceId] = null;
			continue;
		}
		const pressure = parseBoxPressure(value);
		if (pressure) workspaces[workspaceId] = pressure;
	}
	return { type: "box-pressure", snapshot: message.snapshot, workspaces };
}
