import { SANDBOX_PATHS } from "@superset/shared/sandbox/contract";
import type { WakeClock } from "@superset/trpc/lib/sandbox/vercel";
import type { Sandbox } from "@vercel/sandbox";

const WAIT_MS = 5 * 60_000;
const POLL_MS = 5_000;

/** A golden snapshotted mid-hook has native builds without their marker, so forks rebuild them. */
export async function waitForStartHook(
	box: Pick<Sandbox, "runCommand">,
	clock: WakeClock = { now: Date.now, sleep: Bun.sleep },
): Promise<string> {
	const deadline = clock.now() + WAIT_MS;
	for (;;) {
		const result = await box.runCommand("bash", [
			"-c",
			`grep -oE 'hook\\.(exited|failed|none|skipped|start\\.failed).*' ${SANDBOX_PATHS.bootLog} | tail -1`,
		]);
		const outcome = (await result.stdout()).trim();
		if (outcome) return outcome;
		if (clock.now() > deadline) return "no outcome within 5 min";
		await clock.sleep(POLL_MS);
	}
}
