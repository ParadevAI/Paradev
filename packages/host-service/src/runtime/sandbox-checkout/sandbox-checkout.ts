import { existsSync } from "node:fs";
import { join } from "node:path";
import { SANDBOX_PATHS } from "@superset/shared/sandbox/contract";
import { readBootStamps } from "../boot-stamps";

/** A box's checkout lands after host-service answers; anything run in it waits for it. False when it never landed. */
export async function awaitSandboxCheckout({
	sandbox = process.env.SUPERSET_HOST_RUN_MODE === "sandbox",
	readyPath = join(SANDBOX_PATHS.run, "checkout.ready"),
	failed = () =>
		readBootStamps().some((stamp) => stamp.phase === "checkout.clone.failed"),
	timeoutMs = 120_000,
	pollMs = 250,
} = {}): Promise<boolean> {
	if (!sandbox) return true;
	const deadline = Date.now() + timeoutMs;
	while (!existsSync(readyPath)) {
		if (failed() || Date.now() >= deadline) return false;
		await new Promise((resolve) => setTimeout(resolve, pollMs));
	}
	return true;
}
