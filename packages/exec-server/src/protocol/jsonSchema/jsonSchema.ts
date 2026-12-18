import { z } from "zod";
import { errorResponse, events, methods, PROTOCOL_VERSION } from "../protocol";

function toSchema(schema: z.ZodType, io: "input" | "output") {
	const { $schema: _, ...rest } = z.toJSONSchema(schema, { io }) as Record<
		string,
		unknown
	>;
	return rest;
}

export function buildJsonSchema() {
	return {
		$schema: "https://json-schema.org/draft/2020-12/schema",
		title: PROTOCOL_VERSION,
		version: PROTOCOL_VERSION,
		transport: `POST /${PROTOCOL_VERSION}/<method> with a JSON body`,
		methods: Object.fromEntries(
			Object.entries(methods).map(([name, { params, result }]) => [
				name,
				{
					params: toSchema(params, "input"),
					result: toSchema(result, "output"),
				},
			]),
		),
		events: Object.fromEntries(
			Object.entries(events).map(([name, schema]) => [
				name,
				toSchema(schema, "output"),
			]),
		),
		error: toSchema(errorResponse, "output"),
	};
}
