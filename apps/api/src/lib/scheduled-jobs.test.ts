import { expect, test } from "bun:test";
import * as sandbox from "@superset/trpc/lib/sandbox";
import { stub } from "../../test/stub";
import { runScheduledJob } from "./scheduled-jobs";

const renewed: number[] = [];
stub(sandbox, {
	renewChatgptSignIns: async ({ deadline }: { deadline: number }) => {
		renewed.push(deadline);
		return { checked: 2 };
	},
});

test("runs the job its schedule names", async () => {
	const response = await runScheduledJob("renew-chatgpt-sign-ins");
	expect(await response.json()).toEqual({ ok: true, checked: 2 });
	expect(renewed).toHaveLength(1);
});
