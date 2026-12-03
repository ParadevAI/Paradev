import { expect, test } from "bun:test";
import { Client } from "@upstash/qstash";
import { stub } from "../../../test/stub";
import { publishCloudWorkspaceJobBatch } from "./jobs";

stub(Client.prototype, {
	batchJSON: async () => [
		{ messageId: "msg_1", url: "https://api.superset.test/a" },
		{ error: "invalid destination" },
	],
});

test("a batch with a message QStash rejected throws", async () => {
	const apiUrl = process.env.NEXT_PUBLIC_API_URL;
	process.env.NEXT_PUBLIC_API_URL = "https://api.superset.test";
	const job = { path: "/a", body: {}, runLocally: async () => {} };
	try {
		await expect(
			publishCloudWorkspaceJobBatch([job, job], {
				retries: 0,
				flowControl: { key: "k", parallelism: 1 },
			}),
		).rejects.toThrow("QStash rejected 1 of 2");
	} finally {
		process.env.NEXT_PUBLIC_API_URL = apiUrl;
	}
});
