import { CLIError } from "@superset/cli-framework";
import type { Operation } from "@superset/tools";
import type { z } from "zod";
import type { CliToolContext } from "./createCliToolContext";

/** Runs a shared operation and returns it in the CLI's `{ data, message }` shape. */
export async function runOperation<Input extends z.ZodObject, Output>(
	operation: Operation<Input, Output>,
	rawInput: z.input<Input>,
	tools: CliToolContext,
): Promise<{ data: Output; message?: string }> {
	const parsed = operation.input.safeParse(rawInput);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		throw new CLIError(
			`Invalid ${issue?.path.join(".") || "input"}: ${issue?.message ?? "invalid value"}`,
		);
	}
	const data = await operation.run(parsed.data, tools);
	return { data, message: operation.summary?.(data, parsed.data) };
}
