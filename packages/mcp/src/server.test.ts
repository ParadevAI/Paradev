import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "./server";

async function listTools() {
	const server = createMcpServer();
	const [serverTransport, clientTransport] =
		InMemoryTransport.createLinkedPair();
	await server.connect(serverTransport);
	const client = new Client({ name: "test", version: "1.0.0" });
	await client.connect(clientTransport);
	try {
		return (await client.listTools()).tools;
	} finally {
		await client.close();
		await server.close();
	}
}

test("every tool lists a title, also in annotations, and explicit read, destructive and open-world hints", async () => {
	const tools = await listTools();
	expect(tools.length).toBeGreaterThan(40);
	const missing = tools.filter(
		(tool) =>
			!tool.title?.trim() ||
			tool.annotations?.title !== tool.title ||
			typeof tool.annotations?.readOnlyHint !== "boolean" ||
			typeof tool.annotations?.destructiveHint !== "boolean" ||
			typeof tool.annotations?.openWorldHint !== "boolean",
	);
	expect(missing.map((tool) => tool.name)).toEqual([]);
});

type PropertySchema = {
	type?: string | string[];
	anyOf?: PropertySchema[];
	oneOf?: PropertySchema[];
};

function declaresType(schema: PropertySchema): boolean {
	if (schema.type !== undefined) return true;
	const branches = schema.anyOf ?? schema.oneOf;
	return (
		Array.isArray(branches) &&
		branches.length > 0 &&
		branches.every(declaresType)
	);
}

test("every tool input property declares a JSON Schema type", async () => {
	const tools = await listTools();
	const untyped = tools.flatMap((tool) =>
		Object.entries(
			(tool.inputSchema.properties ?? {}) as Record<string, PropertySchema>,
		)
			.filter(([, schema]) => !declaresType(schema))
			.map(([property]) => `${tool.name}.${property}`),
	);
	expect(untyped).toEqual([]);
});
