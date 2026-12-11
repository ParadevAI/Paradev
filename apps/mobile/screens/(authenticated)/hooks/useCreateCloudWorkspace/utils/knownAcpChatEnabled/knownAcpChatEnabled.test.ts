import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { knownAcpChatEnabled } from "./knownAcpChatEnabled";

test("a launch reads the known chat setting at once, and is off while it has never loaded", async () => {
	const queryClient = new QueryClient();
	let fetches = 0;
	const query = {
		queryKey: ["cloud", "userSettings", "get"],
		queryFn: async () => {
			fetches += 1;
			return { experimentalChat: true };
		},
	};
	expect(knownAcpChatEnabled(queryClient, query)).toBe(false);
	expect(fetches).toBe(1);
	await queryClient.getQueryCache().find({ queryKey: query.queryKey })?.promise;
	expect(knownAcpChatEnabled(queryClient, query)).toBe(true);
	expect(fetches).toBe(1);
});
