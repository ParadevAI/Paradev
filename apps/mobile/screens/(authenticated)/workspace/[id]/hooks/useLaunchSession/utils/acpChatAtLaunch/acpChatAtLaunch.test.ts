import { expect, mock, test } from "bun:test";
import { acpChatAtLaunch } from "./acpChatAtLaunch";

test("a known setting is read at once and an unknown one waits", async () => {
	const resolve = mock(() => Promise.resolve(true));
	expect(acpChatAtLaunch({ experimentalChat: false }, resolve)).toBe(false);
	expect(resolve).not.toHaveBeenCalled();
	const waited = acpChatAtLaunch(undefined, resolve);
	expect(waited).toBeInstanceOf(Promise);
	expect(await waited).toBe(true);
	expect(resolve).toHaveBeenCalledTimes(1);
});
