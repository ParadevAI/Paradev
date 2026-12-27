/** An error a person can act on: the CLI prints `hint` under it, the MCP appends it. */
export class ToolError extends Error {
	constructor(
		message: string,
		readonly hint?: string,
		readonly data?: unknown,
	) {
		super(message);
		this.name = "ToolError";
	}
}
