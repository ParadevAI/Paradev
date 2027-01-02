import { cloudWorkspaceVisibilityEnum } from "@superset/db/enums";
import { cloudWorkspaceFailureReason } from "@superset/db/schema";
import { ACTIVE_AGENT_STATUSES } from "@superset/shared/agent-status";
import { CLOUD_AGENT_LAUNCH_SURFACES } from "@superset/shared/cloud-agent-launch";
import { cloudWorkspaceStatusEnum } from "@superset/shared/cloud-workspace-status";
import { z } from "zod";

export const cloudWorkspaceOutputSchema = z.object({
	id: z.string(),
	organizationId: z.string(),
	name: z.string(),
	branch: z.string(),
	baseBranch: z.string(),
	/** @deprecated Internal; the SDK's `CloudWorkspace` type declares it. */
	provider: z.string(),
	/** @deprecated Internal; the SDK's `CloudWorkspace` type declares it. */
	providerSandboxId: z.string(),
	sandboxUrl: z.string().nullable(),
	status: cloudWorkspaceStatusEnum,
	visibility: cloudWorkspaceVisibilityEnum,
	environmentId: z.string(),
	hostVersion: z.string().nullable(),
	/** @deprecated Internal; only the CLI's `--json` output carries it. */
	bootAgentCredentialDigest: z.string().nullable(),
	agentStatus: z.enum(ACTIVE_AGENT_STATUSES).nullable(),
	agentStatusAt: z.date().nullable(),
	prompt: z.string().nullable(),
	description: z.string().nullable(),
	projectId: z.string().nullable(),
	deletedAt: z.date().nullable(),
	/** @deprecated Internal; desktop 1.39.0-2.0.16 reads it. */
	usageStopAt: z.date().nullable(),
	/** @deprecated Internal; only the CLI's `--json` output carries it. */
	sandboxExpiresAt: z.date().nullable(),
	/** @deprecated Internal; only the CLI's `--json` output carries it. */
	sandboxSessionId: z.string().nullable(),
	machineSize: z.string().nullable(),
	createdByUserId: z.string().nullable(),
	failureReason: z.enum(cloudWorkspaceFailureReason.enumValues).nullable(),
	failedAt: z.date().nullable(),
	/** @deprecated Internal; only the CLI's `--json` output carries it. */
	workspaceDrive: z.string().nullable(),
	/** @deprecated Internal; only the CLI's `--json` output carries it. */
	version: z.number(),
	createdAt: z.date(),
	updatedAt: z.date(),
});

const listExtras = {
	createdBy: z
		.object({
			userId: z.string(),
			name: z.string(),
			image: z.string().nullable(),
		})
		.nullable(),
	// `z.array` copies, and superjson sends the array all rows share as a reference.
	presence: z.custom<
		{ userId: string; name: string; image: string | null; lastSeenAt: Date }[]
	>(Array.isArray),
	tags: z.array(z.string()),
};

export const listCloudWorkspacesOutputSchema = z.array(
	cloudWorkspaceOutputSchema.extend(listExtras),
);

export const createCloudWorkspaceOutputSchema =
	cloudWorkspaceOutputSchema.extend({
		initialLaunch: z
			.object({
				agent: z.string(),
				surface: z.enum(CLOUD_AGENT_LAUNCH_SURFACES),
				promptHash: z.string().nullable(),
				/** Null when the launch picks its own terminal id. */
				terminalId: z.string().nullable(),
			})
			.nullable(),
		...listExtras,
		/** Chats of a moving workspace that could not move, and stay where they were. */
		skippedChats: z.array(
			z.object({ chatSessionId: z.string(), reason: z.string() }),
		),
		ticket: z
			.object({ url: z.string(), token: z.string(), expiresAt: z.date() })
			.optional(),
	});

export const setCloudWorkspaceTagsOutputSchema =
	cloudWorkspaceOutputSchema.extend({ tags: listExtras.tags });

export const cloudAgentModesOutputSchema = z.array(
	z.object({
		presetId: z.string(),
		label: z.string(),
		surface: z.enum(CLOUD_AGENT_LAUNCH_SURFACES),
		modes: z.array(
			z.object({
				id: z.string(),
				label: z.string(),
				description: z.string().optional(),
			}),
		),
		/** The mode a launch that names none asks for; null when the agent picks. */
		defaultModeId: z.string().nullable(),
	}),
);
