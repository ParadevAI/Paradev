import {
	type AgentBinary,
	meetsMinVersion,
	parseAgentVersion,
	resolveAgentBinary,
} from "@superset/agent-setup/agent-binary";
import type { ManagedCodingAgent } from "@superset/agent-setup/managed-agent-binaries";
import {
	acpHarnessForPreset,
	cliFloor,
} from "@superset/host-service/acp-catalogue";
import type { RunResult } from "../run-process";

export interface CodingAgentStatus {
	installed: boolean;
	/** `path`: the user's own install, found on their PATH. `paradev`: the copy the app installed. */
	source: AgentBinary["source"] | null;
	path: string | null;
	version: string | null;
	/** The oldest version chat runs, as host-service checks before a chat starts. */
	minVersion: string;
	/** Installed and new enough for chat: the same answer host-service gives. */
	usable: boolean;
	grokSignedIn?: boolean;
}

export interface DetectCodingAgentDeps {
	userPath: () => Promise<string>;
	run: (command: string, args: string[]) => Promise<RunResult>;
	resolve?: (binary: string, pathValue: string) => AgentBinary | null;
}

async function grokSignedIn(
	binaryPath: string,
	run: DetectCodingAgentDeps["run"],
): Promise<boolean | undefined> {
	try {
		const { code, stdout } = await run(binaryPath, [
			"whoami",
			"--format",
			"json",
		]);
		if (code !== 0) {
			console.warn("[coding-agents] grok whoami failed with exit code", code);
			return undefined;
		}
		const authenticated = JSON.parse(stdout)?.isAuthenticated;
		if (typeof authenticated === "boolean") return authenticated;
		console.warn("[coding-agents] grok whoami returned no sign-in status");
	} catch (error) {
		// JSON parse errors can include account details from whoami.
		console.warn(
			"[coding-agents] Could not check Grok sign-in",
			error instanceof SyntaxError ? "invalid JSON" : "command failed",
		);
	}
}

export async function detectCodingAgent(
	agent: ManagedCodingAgent,
	deps: DetectCodingAgentDeps,
	{ checkSignIn = true }: { checkSignIn?: boolean } = {},
): Promise<CodingAgentStatus> {
	const { minVersion } = cliFloor(acpHarnessForPreset(agent) ?? "");
	const binary = (deps.resolve ?? resolveAgentBinary)(
		agent,
		await deps.userPath(),
	);
	if (!binary) {
		return {
			installed: false,
			source: null,
			path: null,
			version: null,
			minVersion,
			usable: false,
		};
	}
	const version = await deps
		.run(binary.path, ["--version"])
		.then((result) => parseAgentVersion(result.stdout))
		.catch(() => null);
	const usable = version !== null && meetsMinVersion(version, minVersion);
	return {
		installed: true,
		source: binary.source,
		path: binary.path,
		version,
		minVersion,
		usable,
		...(checkSignIn && agent === "grok" && usable
			? { grokSignedIn: await grokSignedIn(binary.path, deps.run) }
			: {}),
	};
}
