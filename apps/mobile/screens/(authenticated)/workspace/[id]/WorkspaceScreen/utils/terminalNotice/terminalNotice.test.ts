import { expect, test } from "bun:test";
import { terminalNotice } from "./terminalNotice";

test("only a shown terminal has a bar, and not for its first connect after a wake", () => {
	expect(
		terminalNotice({ terminalShown: false, state: "error", afterWake: false }),
	).toBeNull();
	expect(
		terminalNotice({
			terminalShown: true,
			state: "connecting",
			afterWake: true,
		}),
	).toBeNull();
	expect(
		terminalNotice({
			terminalShown: true,
			state: "connecting",
			afterWake: false,
		}),
	).toBe("connecting");
	expect(
		terminalNotice({
			terminalShown: true,
			state: "reconnecting",
			afterWake: true,
		}),
	).toBe("reconnecting");
});
