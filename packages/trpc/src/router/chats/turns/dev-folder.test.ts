import { expect, test } from "bun:test";
import { boxFolder } from "./dev-folder";

test("the box starts before the folder is read, so a new Dev's seed files are there", async () => {
	const calls: string[] = [];
	const folder = boxFolder({
		agentId: "dev-1",
		ensureBox: async (agentId) => {
			calls.push(`start ${agentId}`);
		},
		boxes: {
			readFiles: async (agentId, paths) => {
				calls.push(`read ${agentId} ${paths.join(",")}`);
				return { "AGENTS.md": "Track bills." };
			},
		},
	});
	expect(await folder.readFiles(["AGENTS.md"], 100)).toEqual({
		"AGENTS.md": "Track bills.",
	});
	expect(calls).toEqual(["start dev-1", "read dev-1 AGENTS.md"]);
});
