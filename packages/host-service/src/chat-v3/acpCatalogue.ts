type AcpTranslator =
	| {
			adapter: string;
			executableEnv: string;
			/** Variables the bundled translator itself reads. */
			adapterEnv?: Record<string, string>;
	  }
	| { adapter?: undefined; executableEnv?: undefined; adapterEnv?: undefined };

export type AcpHarness = {
	registryId: string;
	binary: string;
	args: string[];
	minVersion: string;
	/** For a machine without the CLI; `upgrade` is used when this is absent. */
	install?: string;
	upgrade?: string;
	/** The agent's own mode id that a new chat starts in when it asks for none. */
	startModeId?: string;
	/** The mark in front of an error the agent writes as its reply (see `AcpAdapterOptions`). */
	failureReply?: RegExp;
	/** Plan mode entered from this mode is entered again from Ask (see `AcpAdapterOptions`). */
	replanFromModeId?: string;
	startModelMeta?: (modelId: string) => Record<string, unknown>;
	clientApprovalModes?: boolean;
	/** The agent's modes that Full access runs as, widest first (see `AcpAdapterOptions`). */
	fullAccessOverModeIds?: readonly string[];
	/** Forks a session up to a given message (JetBrains AIR fork point), so a rewind keeps the agent's own history. */
	forkAtMessage?: boolean;
	protocolVersion?: number;
	/** Agent env the user's own environment can still override. */
	envDefaults?: Record<string, string>;
	note: string;
} & AcpTranslator;

export const UNGATED_VERSION = "0.0.0";

export const ACP_HARNESSES: Record<string, AcpHarness> = {
	"claude-acp": {
		registryId: "claude-acp",
		binary: "claude",
		args: [],
		minVersion: "2.1.226",
		adapter: "@agentclientprotocol/claude-agent-acp",
		executableEnv: "CLAUDE_CODE_EXECUTABLE",
		// The adapter serves ACP v2 since 0.95, where steering is not yet
		// supported and turns end differently. Chat is built and tested on v1.
		adapterEnv: { CLAUDE_AGENT_ACP_PROTOCOL: "v1" },
		// Claude Code withholds its Artifact tools from SDK sessions unless
		// CLAUDE_CODE_ARTIFACT is set. Current models send a thought with no text
		// unless a summary is requested, so a long thought shows nothing.
		envDefaults: {
			CLAUDE_CODE_ARTIFACT: "1",
			CLAUDE_CODE_THINKING_DISPLAY: "summarized",
		},
		protocolVersion: 1,
		install:
			process.platform === "win32"
				? "irm https://claude.ai/install.ps1 | iex"
				: "curl -fsSL https://claude.ai/install.sh | bash",
		upgrade: "npm i -g @anthropic-ai/claude-code@latest",
		startModeId: "bypassPermissions",
		replanFromModeId: "bypassPermissions",
		startModelMeta: (model) => ({ claudeCode: { options: { model } } }),
		forkAtMessage: true,
		note: "2.1.226 verified against adapter 0.85.0: session/new returns the same modes and configOptions as 2.1.286. Adapter 0.107.0 verified with 2.1.226 and 2.1.311: a background subagent ends the turn at its reply, the follow-up arrives as a `turn` async task, and steering is advertised.",
	},
	"codex-acp": {
		registryId: "codex-acp",
		binary: "codex",
		args: [],
		minVersion: "0.160.0",
		adapter: "@agentclientprotocol/codex-acp",
		executableEnv: "CODEX_PATH",
		upgrade: "npm i -g @openai/codex@latest",
		startModeId: "agent-full-access",
		forkAtMessage: true,
		// The adapter serves ACP v2 since 2.3 when asked for it. Chat is built and tested on v1.
		protocolVersion: 1,
		note: "Conservative: the adapter drives `codex app-server`, and the release that introduced it is not pinned. The native codex adapter's MIN_CODEX_VERSION is 0.143.0, so this floor is probably lowerable once app-server is verified against an older build. Adapter 2.15.0 verified with 0.177.4.",
	},
	"gemini-acp": {
		registryId: "gemini",
		binary: "gemini",
		args: ["--acp"],
		minVersion: "0.62.0",
		upgrade: "npm i -g @google/gemini-cli@latest",
		note: "Conservative. `--acp` replaced `--experimental-acp`, and the rename release is not pinned beyond being above 0.20.0, which defined only the experimental spelling. Sending `--acp` to a CLI that predates it prints usage and exits 0, which reads as a crash, so the floor errs high.",
	},
	"agy-acp": {
		registryId: "agy",
		binary: "agy",
		args: ["acp"],
		minVersion: "1.5.13",
		upgrade: "agy update",
		startModeId: "bypassPermissions",
		fullAccessOverModeIds: ["auto", "accept-edits", "default"],
		failureReply: /^⚠\uFE0F?\s*/,
		note: "1.5.14 verified: `agy acp` is its own ACP server on protocol v1 and returns modes and model, thought_level and mode config options. 1.5.13 is the floor because it fixed shell commands running outside the session folder and ignored attached file contents, and it includes the 1.5.10 fix for permission requests held back until the next prompt, which hangs a chat. There is no unrestricted mode id, and `--dangerously-skip-permissions` covers the whole process and cannot follow a mode change. Full access is the widest mode on offer with each permission request approved by the adapter: `auto` is absent in a container that blocks user namespaces and on business accounts.",
	},
	"grok-acp": {
		registryId: "grok",
		binary: "grok",
		args: ["agent", "stdio"],
		minVersion: "2.0.31",
		install:
			process.platform === "win32"
				? "irm https://x.ai/cli/unified/install.ps1 | iex"
				: "curl -fsSL https://x.ai/cli/unified/install.sh | bash",
		upgrade: "grok update --channel unified",
		startModeId: "default",
		note: "Grok Build 2.0.31 is the first version verified here. `grok agent stdio` negotiates ACP v1, selects its own authentication method and reports modes and model options on session/new.",
	},
	"opencode-acp": {
		registryId: "opencode",
		binary: "opencode",
		args: ["acp"],
		minVersion: "1.15.5",
		upgrade: "npm i -g opencode-ai@latest",
		note: "1.15.5 verified: initialize reports OpenCode 1.15.5 and session/new returns a session with model options.",
	},
	"pi-acp": {
		registryId: "pi-acp",
		binary: "pi",
		args: [],
		minVersion: UNGATED_VERSION,
		adapter: "pi-acp",
		executableEnv: "PI_ACP_PI_COMMAND",
		note: "Ungated: no pi install was available to verify a floor against, and gating on a guess would reject working versions. It reached the same state before this catalogue, since the harness resolved pi off PATH either way.",
	},
	"pdev-acp": {
		registryId: "pdev-acp",
		binary: "pdev",
		args: ["acp"],
		minVersion: UNGATED_VERSION,
		startModeId: "bypassPermissions",
		clientApprovalModes: true,
		forkAtMessage: true,
		note: "Ungated: every release, from 0.1.0 on, ships `pdev acp`, so there is no older build to reject and no upgrade command. `pdev acp` is its own ACP server, so no adapter. The desktop bundles it and needs no env: pdev signs in to the router through the superset CLI on PATH.",
	},
};

/**
 * The floor for a CLI, by the harness that documents it. The non-ACP harnesses
 * drive the same binaries, so they gate on the same versions.
 */
export function cliFloor(harness: string): {
	minVersion: string;
	install?: string;
	upgrade?: string;
} {
	const entry = ACP_HARNESSES[harness];
	return {
		minVersion: entry?.minVersion ?? UNGATED_VERSION,
		install: entry?.install,
		upgrade: entry?.upgrade,
	};
}

const ACP_HARNESS_BY_PRESET: Record<string, string> = {
	claude: "claude-acp",
	codex: "codex-acp",
	agy: "agy-acp",
	grok: "grok-acp",
	opencode: "opencode-acp",
	pi: "pi-acp",
	pdev: "pdev-acp",
};

export function acpHarnessForPreset(presetId: string): string | undefined {
	return ACP_HARNESS_BY_PRESET[presetId];
}

export function harnessBinary(harness: string): string {
	return (
		ACP_HARNESSES[harness]?.binary ??
		(harness === "claude-code" ? "claude" : harness)
	);
}
