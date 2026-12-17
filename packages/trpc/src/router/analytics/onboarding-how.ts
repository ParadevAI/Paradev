import { db } from "@superset/db/client";
import {
	agentCredentials,
	cloudWorkspaces,
	environments,
	githubInstallations,
	members,
	PRO_ONBOARDING_STEPS,
	type ProOnboardingStep,
	userOnboarding,
} from "@superset/db/schema";
import { and, asc, eq, isNull, or } from "drizzle-orm";

export const ONBOARDING_REQUIREMENT_MET = "onboarding_requirement_met";
export const CLOUD_ONBOARDING_ELIGIBLE = "cloud_onboarding_eligible";
export const ELIGIBLE_STEP = "eligible";
export const REQUIREMENTS_VERSION = 1;

export type OnboardingHow = "self" | "teammate" | "existing";

export interface MetRequirement {
	how: OnboardingHow;
	completedAt: Date;
}

export function isProOnboardingStep(step: unknown): step is ProOnboardingStep {
	return PRO_ONBOARDING_STEPS.some((candidate) => candidate === step);
}

export function howMet({
	userId,
	doneBy,
	doneAt,
	joinedAt,
}: {
	userId: string;
	doneBy: string | null;
	doneAt: Date;
	joinedAt: Date;
}): OnboardingHow {
	if (doneBy === userId) return "self";
	return doneAt < joinedAt ? "existing" : "teammate";
}

/** When the person first saved an agent account outside this database. */
export type RouterAccountLookup = () => Promise<Date | null>;

const noRouterAccount: RouterAccountLookup = async () => null;

async function firstDone(
	userId: string,
	organizationId: string,
	step: ProOnboardingStep,
	routerAccountAt: RouterAccountLookup,
): Promise<{ doneBy: string | null; doneAt: Date } | null> {
	if (step === "github") {
		const [row] = await db
			.select({
				doneBy: githubInstallations.connectedByUserId,
				doneAt: githubInstallations.createdAt,
			})
			.from(githubInstallations)
			.where(
				and(
					eq(githubInstallations.organizationId, organizationId),
					eq(githubInstallations.suspended, false),
				),
			)
			.orderBy(asc(githubInstallations.createdAt))
			.limit(1);
		return row ?? null;
	}
	if (step === "environment") {
		const [row] = await db
			.select({
				doneBy: environments.createdByUserId,
				doneAt: environments.createdAt,
			})
			.from(environments)
			.where(
				and(
					eq(environments.organizationId, organizationId),
					isNull(environments.archivedAt),
					or(
						eq(environments.scope, "organization"),
						eq(environments.createdByUserId, userId),
					),
				),
			)
			.orderBy(asc(environments.createdAt))
			.limit(1);
		return row ?? null;
	}
	const [[row], routerAt] = await Promise.all([
		db
			.select({ doneAt: agentCredentials.createdAt })
			.from(agentCredentials)
			.where(eq(agentCredentials.userId, userId))
			.orderBy(asc(agentCredentials.createdAt))
			.limit(1),
		routerAccountAt(),
	]);
	const times = [row?.doneAt, routerAt].filter((time) => time != null);
	if (times.length === 0) return null;
	const doneAt = new Date(Math.min(...times.map((time) => time.getTime())));
	return { doneBy: userId, doneAt };
}

async function joinedAt(
	userId: string,
	organizationId: string,
): Promise<Date | null> {
	const [member] = await db
		.select({ joinedAt: members.createdAt })
		.from(members)
		.where(
			and(
				eq(members.userId, userId),
				eq(members.organizationId, organizationId),
			),
		)
		.limit(1);
	return member?.joinedAt ?? null;
}

async function stepMet(
	userId: string,
	organizationId: string,
	step: ProOnboardingStep,
	joined: Date,
	routerAccountAt: RouterAccountLookup,
): Promise<MetRequirement | null> {
	const done = await firstDone(userId, organizationId, step, routerAccountAt);
	if (!done) return null;
	return {
		how: howMet({ userId, ...done, joinedAt: joined }),
		completedAt: done.doneAt > joined ? done.doneAt : joined,
	};
}

/** Each pro step's state, or null when the person is not in the organization. */
export async function proRequirements(
	userId: string,
	organizationId: string,
	routerAccountAt: RouterAccountLookup = noRouterAccount,
): Promise<Record<ProOnboardingStep, MetRequirement | null> | null> {
	const joined = await joinedAt(userId, organizationId);
	if (!joined) return null;
	const [github, environment, agent] = await Promise.all(
		PRO_ONBOARDING_STEPS.map((step) =>
			stepMet(userId, organizationId, step, joined, routerAccountAt),
		),
	);
	return {
		github: github ?? null,
		environment: environment ?? null,
		agent: agent ?? null,
	};
}

/** Null when the step is not met, or the person is not in the organization. */
export async function metRequirement(
	userId: string,
	organizationId: string,
	step: ProOnboardingStep,
	routerAccountAt: RouterAccountLookup = noRouterAccount,
): Promise<MetRequirement | null> {
	const joined = await joinedAt(userId, organizationId);
	return joined
		? stepMet(userId, organizationId, step, joined, routerAccountAt)
		: null;
}

export async function hasCloudWorkspace(
	userId: string,
	organizationId: string,
): Promise<boolean> {
	const [row] = await db
		.select({ id: cloudWorkspaces.id })
		.from(cloudWorkspaces)
		.where(
			and(
				eq(cloudWorkspaces.organizationId, organizationId),
				eq(cloudWorkspaces.createdByUserId, userId),
			),
		)
		.limit(1);
	return row !== undefined;
}

export async function hasRecordedStep(
	userId: string,
	organizationId: string,
	step: ProOnboardingStep | typeof ELIGIBLE_STEP,
): Promise<boolean> {
	const [row] = await db
		.select({ step: userOnboarding.step })
		.from(userOnboarding)
		.where(
			and(
				eq(userOnboarding.userId, userId),
				eq(userOnboarding.organizationId, organizationId),
				eq(userOnboarding.flow, "pro"),
				eq(userOnboarding.step, step),
			),
		)
		.limit(1);
	return row !== undefined;
}

/** True only for the first call per person, organization and step. */
export async function recordRequirementMet(
	userId: string,
	organizationId: string,
	step: ProOnboardingStep | typeof ELIGIBLE_STEP,
	completedAt: Date,
): Promise<boolean> {
	const inserted = await db
		.insert(userOnboarding)
		.values({ userId, organizationId, flow: "pro", step, completedAt })
		.onConflictDoNothing()
		.returning({ step: userOnboarding.step });
	return inserted.length > 0;
}
