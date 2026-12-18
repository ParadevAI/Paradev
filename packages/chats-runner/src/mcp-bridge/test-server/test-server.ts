import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
	CallToolRequestSchema,
	ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const server = new Server(
	{ name: "bridge-test-server", version: "1.0.0" },
	{ capabilities: { tools: {} } },
);
server.setRequestHandler(ListToolsRequestSchema, () => ({
	tools: [
		{
			name: "whoami",
			description: "The server's process id.",
			inputSchema: { type: "object" },
		},
		{
			name: "exit",
			description: "Ends the server.",
			inputSchema: { type: "object" },
		},
	],
}));
server.setRequestHandler(CallToolRequestSchema, (request) => {
	if (request.params.name === "exit") process.exit(0);
	return { content: [{ type: "text", text: `pid ${process.pid}` }] };
});
await server.connect(new StdioServerTransport());
