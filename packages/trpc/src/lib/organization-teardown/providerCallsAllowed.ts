import { env } from "../../env";

/** A preview's database branch copies production's rows, and previews share production's sandboxes and objects. */
export function providerCallsAllowed(): boolean {
	return env.VERCEL_ENV !== "preview";
}
