import type { BootStamp } from "@superset/shared/sandbox/boot-stamps";
import { readBootStamps } from "../boot-stamps";

export function sandboxCheckoutEnded(stamps: BootStamp[]): boolean {
	return (
		stamps.length === 0 || stamps.some(({ phase }) => phase === "checkout.end")
	);
}

export function createCheckoutWait(
	ended: () => boolean,
	timeoutMs = 120_000,
	pollMs = 500,
): () => Promise<void> {
	let waiting: Promise<void> | null = null;
	return () => {
		if (!waiting && ended()) waiting = Promise.resolve();
		waiting ??= (async () => {
			const deadline = Date.now() + timeoutMs;
			while (!ended() && Date.now() < deadline)
				await new Promise((resolve) => setTimeout(resolve, pollMs));
		})();
		return waiting;
	};
}

export const awaitSandboxCheckout = createCheckoutWait(
	() =>
		process.env.SUPERSET_HOST_RUN_MODE !== "sandbox" ||
		sandboxCheckoutEnded(readBootStamps()),
);
