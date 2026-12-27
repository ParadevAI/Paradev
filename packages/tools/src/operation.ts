import type { z } from "zod";
import type { ToolContext } from "./context";

export interface ToolHints {
	readOnlyHint: boolean;
	destructiveHint: boolean;
	openWorldHint: boolean;
	idempotentHint?: boolean;
}

export interface Operation<
	Input extends z.ZodObject = z.ZodObject,
	Output = unknown,
> {
	/** The MCP tool name, e.g. `agents_create`. */
	name: string;
	/** The CLI command path, e.g. `["agents", "create"]`. */
	cli: readonly string[];
	title: string;
	description: string;
	annotations: ToolHints;
	input: Input;
	run(input: z.output<Input>, ctx: ToolContext): Promise<Output>;
	/** One-line human summary of a result; the CLI prints it. */
	summary?(output: Output, input: z.output<Input>): string;
}

export function defineOperation<Input extends z.ZodObject, Output>(
	operation: Operation<Input, Output>,
): Operation<Input, Output> {
	return operation;
}

// biome-ignore lint/suspicious/noExplicitAny: a registry holds operations of every input and output type
export type AnyOperation = Operation<any, any>;
