import { expect, it } from "bun:test";
import { provisionedSince } from "./provisioningSince";

it("keeps the time provisioning ended across remounts, and resets when it provisions again", () => {
	expect(provisionedSince("remounted", true)).toBeNull();
	const ended = provisionedSince("remounted", false);
	expect(ended).not.toBeNull();
	expect(provisionedSince("remounted", false)).toBe(ended);
	expect(provisionedSince("remounted", true)).toBeNull();
});
