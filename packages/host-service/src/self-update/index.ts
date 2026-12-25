import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { HostInstallSource } from "@superset/shared/host-version";
import { env } from "../env";
import { getHostInstallSource } from "../install-source";

export type SelfUpdatePhase = "idle" | "downloading" | "restarting" | "failed";

/**
 * Written by the process that ran an update, read by whatever process
 * serves next, so the outcome survives the restart in between.
 */
export interface LastUpdateResult {
	outcome: "updated" | "rolled-back" | "failed";
	from: string;
	to: string;
	at: number;
	error?: string;
}

export interface SelfUpdateStatus {
	phase: SelfUpdatePhase;
	target: string | null;
	startedAt: number | null;
	error: string | null;
	/** True when this process can update itself in place. */
	updatable: boolean;
	installSource: HostInstallSource;
	lastResult: LastUpdateResult | null;
}

export function updateStatus(): SelfUpdateStatus {
	let lastResult: LastUpdateResult | null = null;
	try {
		const marker = join(dirname(env.HOST_DB_PATH), "host-update.json");
		lastResult = JSON.parse(readFileSync(marker, "utf8")) as LastUpdateResult;
	} catch {}
	return {
		phase: "idle",
		target: null,
		startedAt: null,
		error: null,
		updatable: false,
		installSource: getHostInstallSource(),
		lastResult,
	};
}
