import { describe, expect, it } from "bun:test";
import type { ToolContext } from "../../context";
import { hostsList } from "./list";

function context(
	hostPresence: ToolContext["hostPresence"],
	inputs: unknown[] = [],
): ToolContext {
	return {
		organizationId: "org",
		hostPresence,
		api: {
			host: {
				list: {
					query: async (input: { presence?: boolean }) => {
						inputs.push(input);
						return [
							{
								id: "a",
								name: "A",
								online: input.presence === false ? null : true,
							},
						];
					},
				},
			},
		},
	} as unknown as ToolContext;
}

describe("hosts_list", () => {
	it("asks the API for rows only when presence can be read without it", async () => {
		const inputs: unknown[] = [];
		const hosts = await hostsList.run(
			{},
			context(async () => ({ a: false }), inputs),
		);
		expect(inputs).toEqual([{ organizationId: "org", presence: false }]);
		expect(hosts as unknown[]).toEqual([{ id: "a", name: "A", online: false }]);
	});

	it("takes presence from the API when it cannot be read elsewhere", async () => {
		const inputs: unknown[] = [];
		const hosts = await hostsList.run(
			{},
			context(async () => null, inputs),
		);
		expect(inputs).toEqual([
			{ organizationId: "org", presence: false },
			{ organizationId: "org" },
		]);
		expect(hosts as unknown[]).toEqual([{ id: "a", name: "A", online: true }]);
	});
});
