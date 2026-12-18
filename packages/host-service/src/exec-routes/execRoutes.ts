import { type ExecServer, execServerHandler } from "@superset/exec-server";
import type { Hono } from "hono";
import type { HostAuthProvider } from "../providers/host-auth";

export function registerExecRoutes(
	app: Hono,
	options: { server: ExecServer; hostAuth: HostAuthProvider },
): void {
	const handle = execServerHandler(options.server, (request) =>
		options.hostAuth.validate(request),
	);
	app.all("/exec/v1/*", (c) => handle(c.req.raw));
}
