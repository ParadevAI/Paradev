import { platform } from "node:os";
import { TRPCError } from "@trpc/server";
import { type AgyAuth, readAgyAuth } from "../usage/agy-quota";

const READ_TIMEOUT_MS = 6_000;

export type ReadAgyAuth = (signal: AbortSignal) => Promise<AgyAuth | null>;

export async function agySubscriptionBody(
	label: string | null,
	readAuth: ReadAgyAuth = readAgyAuth,
	os: NodeJS.Platform = platform(),
): Promise<Record<string, unknown>> {
	if (os !== "darwin") {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message:
				"Paradev can read the Antigravity sign-in only on macOS. Add the subscription from a Mac, or use a Gemini API key.",
		});
	}
	const auth = await readAuth(AbortSignal.timeout(READ_TIMEOUT_MS));
	const token = auth?.token?.refresh_token?.trim();
	if (!token) {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message:
				"No Antigravity sign-in on this machine. Run `agy`, sign in with Google, then try again.",
		});
	}
	return {
		agent: "agy",
		kind: "subscription",
		token,
		email: auth?.email ?? null,
		label,
	};
}
