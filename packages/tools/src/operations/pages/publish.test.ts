import { expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { pagesPublish } from "./publish";

const PAGE_ID = "3f7a1c22-9c2e-4e3a-9a8b-1f0b6c2d4e55";
let published: Record<string, unknown> | undefined;

function context(linked: boolean): ToolContext {
	return {
		organizationId: "org",
		api: {
			page: {
				assets: {
					upload: { mutate: async () => ({ fileId: "file", upload: null }) },
				},
				publish: {
					mutate: async (input: Record<string, unknown>) => {
						published = input;
						return { id: PAGE_ID, version: 1, url: "https://pages/x", linked };
					},
				},
			},
		} as unknown as ToolContext["api"],
		workspaceHost: async () => {
			throw new Error("unused");
		},
		host: async () => {
			throw new Error("unused");
		},
	};
}

const call = async (input: Record<string, unknown>) => {
	const parsed = pagesPublish.input.parse({ html: "<h1>hi</h1>", ...input });
	return (await pagesPublish.run(
		parsed,
		context(Boolean(input.workspaceId)),
	)) as Record<string, unknown>;
};

test("publishes with no workspace at all", async () => {
	const result = await call({});
	expect(published).toMatchObject({ fileId: "file", filename: "page.html" });
	expect(published?.workspaceId).toBeUndefined();
	expect(result.id).toBe(PAGE_ID);
});

test("an unanchored publish comes back saying how to version it", async () => {
	const result = await call({});
	expect(result.republish).toContain(PAGE_ID);
	expect(result.republish).toContain("pageId");
});

test("a workspace publish says nothing — the entry path versions it", async () => {
	const result = await call({
		workspaceId: "9f1ca3e7-df91-43a1-bfa2-b4f9ac14aeb0",
		entryPath: "reports/q3.html",
	});
	expect(result.linked).toBe(true);
	expect(result.republish).toBeUndefined();
});

test("a publish by id says nothing — that caller already holds the id", async () => {
	const result = await call({ pageId: PAGE_ID });
	expect(result.linked).toBe(false);
	expect(result.republish).toBeUndefined();
});

test("an empty description or label is not sent, so it cannot wipe the old one", async () => {
	await call({ pageId: PAGE_ID, description: "", label: "" });
	expect(published).not.toHaveProperty("description");
	expect(published).not.toHaveProperty("label");
});

test("accepts null for an omitted field", async () => {
	await call({ pageId: PAGE_ID, title: null, visibility: null });
	expect(published?.title).toBeUndefined();
});

test("still refuses half a workspace key", () => {
	expect(() =>
		pagesPublish.input.parse({ html: "<h1>hi</h1>", entryPath: "a.html" }),
	).toThrow();
});
