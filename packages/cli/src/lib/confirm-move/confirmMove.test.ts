import { expect, test } from "bun:test";
import { confirmMove } from "./confirmMove";

const move = {
	consequence: "Moving this workspace stops its agents",
	rerun: "paradev workspaces move ws-1 --to cloud",
};

test("refuses a move without a terminal until --yes is passed", async () => {
	await expect(
		confirmMove({ ...move, yes: undefined, isTerminal: false }),
	).rejects.toMatchObject({
		message: move.consequence,
		suggestion: `Ask the person. When they agree, run: ${move.rerun} --yes`,
	});
	await confirmMove({ ...move, yes: true, isTerminal: false });
});
