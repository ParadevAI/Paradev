import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { CLIError } from "@superset/cli-framework";
import type { AppRouter as HostServiceRouter } from "@superset/host-service/trpc";
import { getHostId } from "@superset/shared/host-info";
import { SUPERSET_LAUNCH_SOURCE_HEADER } from "@superset/shared/host-routing";
import {
	createSandboxAccess,
	type SandboxGrant,
} from "@superset/shared/sandbox/access";
import { SANDBOX_GATE_READDRESSED_HEADER } from "@superset/shared/sandbox/gate";
import {
	callWithWake,
	SANDBOX_PROVISIONING_STATUS,
} from "@superset/shared/sandbox/reach";
import { createTRPCClient, httpBatchLink, TRPCClientError } from "@trpc/client";
import SuperJSON from "superjson";
import type { ApiClient } from "../api-client";
import { readJwtClaim } from "./readJwtClaim";
import {
	HOST_MAX_URL_LENGTH,
	type HostServiceClient,
	type ResolvedHostTarget,
} from "./resolveHostTarget";

type HostWorkspaceRows = Awaited<
	ReturnType<HostServiceClient["workspace"]["list"]["query"]>
>;

type Ticket = SandboxGrant;

const REACH_TIMEOUT_MS = 8_000;
/** A ticket without an address waits while the gate holds a box being made. */
const UNADDRESSED_REACH_TIMEOUT_MS = 75_000;

class NoAnswerError extends CLIError {
	constructor(workspaceId: string, cause: unknown) {
		super(
			`Cloud workspace ${workspaceId} did not answer: ${cause instanceof Error ? cause.message : String(cause)}`,
			"Check it with: paradev workspaces list",
		);
	}
}

function ticketsPath(): string {
	return join(resolveAppHomeDir(), "cloud-workspace-tickets.json");
}

/**
 * host-service inside a cloud workspace's sandbox, reached through the gate:
 * the cached ticket, then a fresh one, then one explicit wake. A box still
 * being set up is never woken.
 */
export async function resolveCloudWorkspaceTarget(options: {
	api: ApiClient;
	organizationId: string;
	workspaceId: string;
}): Promise<{ target: ResolvedHostTarget; workspaces: HostWorkspaceRows }> {
	const key = `${options.organizationId}:${options.workspaceId}`;
	const access = createSandboxAccess<Ticket>((id, wake) =>
		askApi(options, () =>
			wake
				? options.api.cloudWorkspace.access.mutate({ id, wake: true })
				: mintTicket(options.api, id),
		),
	);
	return callWithWake({
		access,
		workspaceId: options.workspaceId,
		cached: readTickets()[key] ?? null,
		call: async (ticket) => {
			const addressed = readJwtClaim(ticket.token, "target") !== null;
			const reached = await reach(
				options.workspaceId,
				ticket,
				addressed ? REACH_TIMEOUT_MS : UNADDRESSED_REACH_TIMEOUT_MS,
			).catch((error) => {
				saveTicket(key, null);
				throw error;
			});
			if (addressed) saveTicket(key, ticket);
			return reached;
		},
		isUnanswered: (error) => error instanceof NoAnswerError,
	});
}

async function mintTicket(api: ApiClient, id: string) {
	const minted = await api.cloudWorkspace.tickets.mutate({ ids: [id] }).then(
		({ tickets }) => tickets.find((ticket) => ticket.id === id),
		(error: Error) =>
			/No procedure found on path "?cloudWorkspace\.tickets/.test(error.message)
				? api.cloudWorkspace.hostTicket.mutate({ id })
				: Promise.reject(error),
	);
	if (minted) return minted;
	throw new CLIError(
		`No cloud workspace ${id} you can open`,
		"Pass --local for a workspace on this machine, or --host <id> for another host",
	);
}

async function reach(
	workspaceId: string,
	ticket: Ticket,
	timeoutMs: number,
): Promise<{
	target: ResolvedHostTarget;
	workspaces: HostWorkspaceRows;
}> {
	const target = targetFor(workspaceId, ticket);
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const workspaces = await Promise.race([
			target.client.workspace.list.query(),
			new Promise<never>((_, reject) => {
				timer = setTimeout(
					() => reject(new Error(`no answer within ${timeoutMs / 1000} s`)),
					timeoutMs,
				);
			}),
		]);
		return { target, workspaces };
	} catch (error) {
		const cause =
			error instanceof TRPCClientError && error.cause ? error.cause : error;
		throw cause instanceof CLIError
			? cause
			: new NoAnswerError(workspaceId, cause);
	} finally {
		clearTimeout(timer);
	}
}

async function gateFetch(...args: Parameters<typeof fetch>): Promise<Response> {
	const response = await fetch(...args);
	if (response.status === SANDBOX_PROVISIONING_STATUS) {
		throw new CLIError(
			"The cloud workspace is still being set up",
			"Try again in a minute; check it with: paradev workspaces list",
		);
	}
	if (response.headers.has(SANDBOX_GATE_READDRESSED_HEADER)) {
		throw new Error("its address moved");
	}
	if (!response.ok && !response.headers.get("content-type")?.includes("json")) {
		throw new Error(`the gate answered ${response.status}`);
	}
	return response;
}

async function askApi(
	options: { workspaceId: string },
	request: () => Promise<{ url: string; token: string; expiresAt: Date }>,
): Promise<Ticket> {
	try {
		const access = await request();
		return {
			url: access.url,
			token: access.token,
			expiresAt: new Date(access.expiresAt).getTime(),
		};
	} catch (error) {
		if (!(error instanceof TRPCClientError)) throw error;
		const code = error.data?.code;
		if (code === "NOT_FOUND") {
			throw new CLIError(
				`No cloud workspace ${options.workspaceId} in this organization`,
				"Pass --local for a workspace on this machine, or --host <id> for another host",
			);
		}
		throw new CLIError(
			`Cloud workspace ${options.workspaceId}: ${error.message}`,
			code === "TIMEOUT"
				? "The sandbox is still starting; try again in a few seconds"
				: code === "UNAUTHORIZED"
					? "Run: paradev auth login"
					: "Check it with: paradev workspaces list",
		);
	}
}

function targetFor(workspaceId: string, ticket: Ticket): ResolvedHostTarget {
	return {
		kind: "cloud",
		hostId: `cloud:${workspaceId}`,
		client: createTRPCClient<HostServiceRouter>({
			links: [
				httpBatchLink({
					url: `${ticket.url}/trpc`,
					maxURLLength: HOST_MAX_URL_LENGTH,
					transformer: SuperJSON,
					fetch: gateFetch as Parameters<typeof httpBatchLink>[0]["fetch"],
					headers: {
						Authorization: `Bearer ${ticket.token}`,
						"x-superset-client-machine-id": getHostId(),
						[SUPERSET_LAUNCH_SOURCE_HEADER]: "cli",
					},
				}),
			],
		}),
		ws: {
			baseWsUrl: ticket.url.replace(/^http/, "ws"),
			token: ticket.token,
		},
	};
}

function readTickets(): Record<string, Ticket> {
	const path = ticketsPath();
	if (!existsSync(path)) return {};
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return {};
	}
}

function saveTicket(key: string, ticket: Ticket | null): void {
	const now = Date.now();
	const kept = Object.fromEntries(
		Object.entries(readTickets()).filter(
			([entryKey, entry]) => entryKey !== key && entry.expiresAt > now,
		),
	);
	if (ticket) {
		kept[key] = {
			url: ticket.url,
			token: ticket.token,
			expiresAt: ticket.expiresAt,
		};
	}
	const path = ticketsPath();
	try {
		writeFileSync(path, JSON.stringify(kept), { mode: 0o600 });
		chmodSync(path, 0o600);
	} catch {
		// A ticket that cannot be cached is minted again next call.
	}
}
