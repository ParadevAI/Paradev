import { z } from "zod";
import { MAX_ATTACHMENTS } from "./attachment-limits";
import { HOST_AGENT_PRESETS } from "./host-agent-presets";

/**
 * The presets a sandbox can launch. Their CLIs come from the agents drive
 * (`AGENT_TOOLS` in `packages/sandbox/src/agent-tools.ts`), which also
 * carries opencode and pi; carrying a CLI does not make it launchable here.
 */
const INSTALLED_IN_SANDBOX = new Set([
	"claude",
	"codex",
	"pdev",
	"agy",
	"grok",
]);

/**
 * The installed presets that can run as a chat in the sandbox: claude and codex
 * through the ACP adapters `packages/sandbox/src/assets/produce.ts` bundles,
 * pdev, agy and grok through their own ACP servers.
 */
const CHAT_IN_SANDBOX = new Set(["claude", "codex", "pdev", "agy", "grok"]);

export const CLOUD_AGENT_IDS: readonly string[] = HOST_AGENT_PRESETS.filter(
	(preset) => INSTALLED_IN_SANDBOX.has(preset.presetId),
).map((preset) => preset.presetId);

/** The prompt reaches host-service as one command-line argument, and the kernel limits its size. */
export const CLOUD_AGENT_PROMPT_MAX_LENGTH = 20_000;

export function isCloudAgentId(id: string): boolean {
	return CLOUD_AGENT_IDS.includes(id);
}

export function signsInOnWorkspace(agent: string | undefined): boolean {
	return agent === "grok";
}

export function supportsCloudAgentChat(agent: string | undefined): boolean {
	return !!agent && CHAT_IN_SANDBOX.has(agent);
}

export const CLOUD_AGENT_LAUNCH_SURFACES = ["terminal", "chat"] as const;
export type CloudAgentLaunchSurface =
	(typeof CLOUD_AGENT_LAUNCH_SURFACES)[number];

/**
 * What a cloud workspace launches on first boot: a built-in agent and its
 * prompt. The API validates it, provisioning hands it to the sandbox as
 * environment, and host-service runs it the way a local host runs an agent
 * for a new workspace. Custom agents follow once they live in the cloud
 * (SUPER-2127); until then only the built-in presets are launchable here.
 */
export const cloudAgentLaunchSchema = z.object({
	agent: z.string().refine(isCloudAgentId, "unknown cloud agent"),
	prompt: z.string().max(CLOUD_AGENT_PROMPT_MAX_LENGTH),
	model: z.string().min(1).optional(),
	effort: z.string().min(1).optional(),
	mode: z.string().min(1).optional(),
	/**
	 * Cloud uploads the agent is launched with. A sandbox has no host to write
	 * them to at create time, so the ids travel and the box pulls the bytes
	 * itself once host-service is up.
	 */
	attachmentFileIds: z.array(z.string().uuid()).max(MAX_ATTACHMENTS).optional(),
	surface: z.enum(CLOUD_AGENT_LAUNCH_SURFACES).optional(),
	/**
	 * Set only by cloud automation dispatch. A manual create must not name a
	 * run: the box reports this id, and the API trusts it as the correlation.
	 */
	automationRunId: z.string().uuid().optional(),
	/**
	 * The terminal id the agent launches under, chosen by whoever created the
	 * workspace so it can open the agent's pane by that exact id.
	 */
	terminalId: z.string().uuid().optional(),
	/** The chat session id a chat launch takes when it is free, so its creator can open the chat by that id. */
	sessionId: z.string().uuid().optional(),
});

export type CloudAgentLaunch = z.infer<typeof cloudAgentLaunchSchema>;

export type CloudAgentLaunchDescriptor = {
	agent: string;
	surface: CloudAgentLaunchSurface;
	promptHash: string | null;
	/** Null when the launch picks its own terminal id. */
	terminalId: string | null;
};

/** A launch a box has not started yet, with the prompt its waiting pane shows. */
export type PendingCloudAgentLaunch = CloudAgentLaunchDescriptor & {
	prompt: string;
};

export async function hashCloudAgentPrompt(prompt: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(prompt),
	);
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}

export async function describeCloudAgentLaunch(
	launch: CloudAgentLaunch | undefined,
): Promise<CloudAgentLaunchDescriptor | null> {
	if (!launch) return null;
	return {
		agent: launch.agent,
		surface: launch.surface === "chat" ? "chat" : "terminal",
		promptHash: launch.prompt.trim()
			? await hashCloudAgentPrompt(launch.prompt)
			: null,
		terminalId: launch.terminalId ?? null,
	};
}

const ENV = {
	agent: "SUPERSET_SANDBOX_AGENT",
	prompt: "SUPERSET_SANDBOX_AGENT_PROMPT",
	model: "SUPERSET_SANDBOX_AGENT_MODEL",
	effort: "SUPERSET_SANDBOX_AGENT_EFFORT",
	mode: "SUPERSET_SANDBOX_AGENT_MODE",
	attachments: "SUPERSET_SANDBOX_AGENT_ATTACHMENTS",
	surface: "SUPERSET_SANDBOX_AGENT_SURFACE",
	automationRunId: "SUPERSET_SANDBOX_AGENT_AUTOMATION_RUN_ID",
	terminalId: "SUPERSET_SANDBOX_AGENT_TERMINAL_ID",
	sessionId: "SUPERSET_SANDBOX_AGENT_SESSION_ID",
} as const;

/** Every variable the launch travels in; stripped when a sandbox is promoted. */
export const CLOUD_AGENT_LAUNCH_ENV_NAMES: readonly string[] =
	Object.values(ENV);

export function cloudAgentLaunchToEnv(
	launch: CloudAgentLaunch | undefined,
): Record<string, string> {
	if (!launch) return {};
	return {
		[ENV.agent]: launch.agent,
		[ENV.prompt]: launch.prompt,
		...(launch.model ? { [ENV.model]: launch.model } : {}),
		...(launch.effort ? { [ENV.effort]: launch.effort } : {}),
		...(launch.mode ? { [ENV.mode]: launch.mode } : {}),
		...(launch.attachmentFileIds?.length
			? { [ENV.attachments]: launch.attachmentFileIds.join(",") }
			: {}),
		...(launch.surface ? { [ENV.surface]: launch.surface } : {}),
		...(launch.automationRunId
			? { [ENV.automationRunId]: launch.automationRunId }
			: {}),
		...(launch.terminalId ? { [ENV.terminalId]: launch.terminalId } : {}),
		...(launch.sessionId ? { [ENV.sessionId]: launch.sessionId } : {}),
	};
}

export function readCloudAgentLaunch(
	env: Record<string, string | undefined>,
): CloudAgentLaunch | null {
	const agent = env[ENV.agent];
	if (!agent) return null;
	return {
		agent,
		prompt: env[ENV.prompt] ?? "",
		model: env[ENV.model] || undefined,
		effort: env[ENV.effort] || undefined,
		mode: env[ENV.mode] || undefined,
		attachmentFileIds: splitAttachmentIds(env[ENV.attachments]),
		surface: env[ENV.surface] === "chat" ? "chat" : undefined,
		automationRunId: readUuid(env[ENV.automationRunId]),
		terminalId: readUuid(env[ENV.terminalId]),
		sessionId: readUuid(env[ENV.sessionId]),
	};
}

function readUuid(value: string | undefined): string | undefined {
	return value && z.string().uuid().safeParse(value).success
		? value
		: undefined;
}

function splitAttachmentIds(value: string | undefined): string[] | undefined {
	const ids = (value ?? "")
		.split(",")
		.map((id) => id.trim())
		.filter(Boolean);
	return ids.length > 0 ? ids : undefined;
}
