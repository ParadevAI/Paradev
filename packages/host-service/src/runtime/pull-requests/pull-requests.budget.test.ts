import { Database } from "bun:sqlite";
import { describe, expect, setSystemTime, test } from "bun:test";
import { resolve } from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../db";
import * as schema from "../../db/schema";
import { workspaces } from "../../db/schema";
import { PullRequestRuntimeManager } from "./pull-requests";
import type { WorkspaceRefsSnapshot } from "./utils/workspace-refs";

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../../drizzle");
const T0 = Date.UTC(2026, 0, 1);
const MINUTE = 60_000;
const SWEEP_MS = 5 * MINUTE;
const CI_MS = 8 * MINUTE;

interface Fleet {
	workspaces: number;
	repos: number;
	pushEveryMs: number;
	coreQuota: number;
}

interface Counts {
	spawns: number;
	restCharged: number;
	restNotModified: number;
	graphql: number;
	rateLimited: number;
}

function simulate(fleet: Fleet, durationMs: number) {
	const sqlite = new Database(":memory:");
	const db = drizzle(sqlite, { schema }) as unknown as HostDb;
	migrate(db as never, { migrationsFolder: MIGRATIONS_FOLDER });

	const counts: Counts = {
		spawns: 0,
		restCharged: 0,
		restNotModified: 0,
		graphql: 0,
		rateLimited: 0,
	};
	const resetAt = T0 + 60 * MINUTE;
	const branches = new Map<
		string,
		{ repo: string; number: number; sha: string; pushedAt: number }
	>();

	for (let r = 0; r < fleet.repos; r++) {
		db.insert(schema.projects)
			.values({
				id: `p${r}`,
				repoPath: `/repo${r}`,
				createdAt: T0,
				repoProvider: "github",
				repoOwner: "acme",
				repoName: `repo${r}`,
				repoUrl: `https://github.com/acme/repo${r}.git`,
				remoteName: "origin",
			})
			.run();
	}
	for (let i = 0; i < fleet.workspaces; i++) {
		const repo = `repo${i % fleet.repos}`;
		branches.set(`feat-${i}`, {
			repo,
			number: 100 + i,
			sha: `sha-${i}-0`,
			pushedAt: T0 - CI_MS,
		});
		db.insert(schema.workspaces)
			.values({
				id: `ws${i}`,
				projectId: `p${i % fleet.repos}`,
				worktreePath: `/wt/${i}`,
				branch: `feat-${i}`,
				createdAt: T0,
				headSha: `sha-${i}-0`,
				upstreamOwner: "acme",
				upstreamRepo: repo,
				upstreamBranch: `feat-${i}`,
			})
			.run();
	}

	const prNode = (branch: string) => {
		const b = branches.get(branch);
		if (!b) return null;
		return {
			number: b.number,
			title: `PR ${b.number}`,
			html_url: `https://github.com/acme/${b.repo}/pull/${b.number}`,
			state: "open",
			draft: false,
			merged_at: null,
			updated_at: new Date(b.pushedAt).toISOString(),
			head: {
				ref: branch,
				sha: b.sha,
				repo: { name: b.repo, owner: { login: "acme" } },
			},
			base: { repo: { full_name: `acme/${b.repo}` } },
		};
	};

	const graphqlNode = (
		branch: string,
		b: { repo: string; number: number; sha: string; pushedAt: number },
	) => {
		const done = Date.now() - b.pushedAt >= CI_MS;
		return {
			number: b.number,
			title: `PR ${b.number}`,
			url: `https://github.com/acme/${b.repo}/pull/${b.number}`,
			state: "OPEN",
			isDraft: false,
			headRefName: branch,
			headRefOid: b.sha,
			isCrossRepository: false,
			updatedAt: new Date(b.pushedAt).toISOString(),
			mergedAt: null,
			headRepositoryOwner: { login: "acme" },
			headRepository: { name: b.repo },
			mergeQueueEntry: null,
			reviews: { nodes: [] },
			commits: {
				nodes: [
					{
						commit: {
							statusCheckRollup: {
								contexts: {
									nodes: [
										{
											__typename: "CheckRun",
											name: "ci",
											status: done ? "COMPLETED" : "IN_PROGRESS",
											conclusion: done ? "SUCCESS" : null,
											detailsUrl: "https://example.test/ci",
											startedAt: null,
											completedAt: null,
										},
									],
								},
							},
						},
					},
				],
			},
		};
	};

	const restBody = (path: string, args: string[]): unknown => {
		const head = args
			.find((arg) => arg.startsWith("head="))
			?.slice("head=acme:".length);
		if (/\/pulls$/.test(path)) {
			if (head) {
				const node = prNode(head);
				return node ? [node] : [];
			}
			return [...branches.keys()].map(prNode);
		}
		const sha = /\/commits\/([^/]+)\//.exec(path)?.[1];
		if (sha && path.endsWith("/check-runs")) {
			const b = [...branches.values()].find((v) => v.sha === sha);
			const done = b ? Date.now() - b.pushedAt >= CI_MS : true;
			return {
				check_runs: [
					{
						name: "ci",
						status: done ? "completed" : "in_progress",
						conclusion: done ? "success" : null,
						html_url: "https://example.test/ci",
						started_at: null,
						completed_at: null,
					},
				],
			};
		}
		if (sha) return [];
		const number = Number(/\/pulls\/(\d+)/.exec(path)?.[1]);
		if (path.endsWith("/reviews")) return [];
		const branch = [...branches.entries()].find(
			([, v]) => v.number === number,
		)?.[0];
		return branch ? prNode(branch) : null;
	};

	const rateLimitError = () => {
		counts.rateLimited++;
		const reset = Math.floor(resetAt / 1000);
		return Object.assign(
			new Error("Command failed: gh api\ngh: API rate limit exceeded"),
			{
				code: 1,
				stdout: `HTTP/2.0 403 Forbidden\nX-Ratelimit-Remaining: 0\nX-Ratelimit-Reset: ${reset}\n\n{"message":"API rate limit exceeded"}`,
				stderr: "gh: API rate limit exceeded for user ID 1. (HTTP 403)",
			},
		);
	};

	const execGh = async (args: string[]) => {
		counts.spawns++;
		if (args[1] === "graphql") {
			if (
				Date.now() < resetAt &&
				counts.restCharged + counts.graphql >= fleet.coreQuota
			) {
				throw rateLimitError();
			}
			counts.graphql++;
			const fields = new Map(
				args
					.filter((_, index) => args[index - 1] === "-f")
					.map((field) => [
						field.slice(0, field.indexOf("=")),
						field.slice(field.indexOf("=") + 1),
					]),
			);
			if (!fields.get("query")?.includes("BatchedPullRequest")) {
				return {
					data: { repository: { pullRequest: { mergeQueueEntry: null } } },
				};
			}
			const repository: Record<string, unknown> = {};
			for (const [name, branch] of fields) {
				if (!/^h\d+$/.test(name)) continue;
				const b = branches.get(branch);
				repository[name] = {
					nodes: b ? [graphqlNode(branch, b)] : [],
				};
			}
			return { data: { repository } };
		}
		const path = args.find((arg) => arg.startsWith("repos/")) ?? "";
		const body = JSON.stringify(restBody(path, args));
		const etag = `"${Bun.hash(body).toString(16)}"`;
		const sentEtag = args
			.find((arg) => arg.startsWith("If-None-Match: "))
			?.slice("If-None-Match: ".length);
		if (sentEtag === etag) {
			counts.restNotModified++;
			throw Object.assign(new Error("HTTP 304"), {
				code: 1,
				stdout: `HTTP/2.0 304 Not Modified\nEtag: ${etag}\n\n`,
			});
		}
		if (
			Date.now() < resetAt &&
			counts.restCharged + counts.graphql >= fleet.coreQuota
		) {
			throw rateLimitError();
		}
		counts.restCharged++;
		if (!args.includes("--include")) return JSON.parse(body);
		return `HTTP/2.0 200 OK\nEtag: ${etag}\n\n${body}`;
	};

	const readWorkspaceRefs = async (
		worktreePath: string,
	): Promise<WorkspaceRefsSnapshot> => {
		const branch = `feat-${worktreePath.split("/").pop()}`;
		const b = branches.get(branch);
		return {
			branch,
			headSha: b?.sha ?? null,
			upstream: b ? { owner: "acme", name: b.repo, branch } : null,
		} as WorkspaceRefsSnapshot;
	};

	const manager = new PullRequestRuntimeManager({
		db,
		execGh: execGh as never,
		git: (async () => {
			throw new Error("git is not used: project metadata is seeded");
		}) as never,
		github: (async () => {
			counts.spawns++;
			throw new Error("Not Found");
		}) as never,
		gitWatcher: { onChanged: () => () => {} } as never,
		readWorkspaceRefs,
		worktreeExists: () => true,
	});
	const internals = manager as unknown as {
		refreshEligibleProjects(): Promise<void>;
		enqueueWorkspaceSync(id: string): Promise<void>;
	};

	return {
		counts,
		async run() {
			const tickMs = 10_000;
			const originalWarn = console.warn;
			console.warn = () => {};
			try {
				for (let t = 0; t < durationMs; t += tickMs) {
					setSystemTime(new Date(T0 + t));
					const jobs: Promise<void>[] = [];
					if (t % SWEEP_MS === 0)
						jobs.push(internals.refreshEligibleProjects());
					for (let i = 0; i < fleet.workspaces; i++) {
						const offset =
							Math.floor((i * fleet.pushEveryMs) / fleet.workspaces / tickMs) *
							tickMs;
						if (t === 0 || (t - offset) % fleet.pushEveryMs !== 0) continue;
						const b = branches.get(`feat-${i}`);
						if (!b) continue;
						b.sha = `sha-${i}-${t}`;
						b.pushedAt = T0 + t;
						jobs.push(internals.enqueueWorkspaceSync(`ws${i}`));
					}
					await Promise.all(jobs);
				}
			} finally {
				console.warn = originalWarn;
				manager.stop();
				setSystemTime();
			}
		},
		staleWorkspaces(lastSweepAt: number) {
			return [...branches].flatMap(([branch, b], index) => {
				if (b.pushedAt > lastSweepAt) return [];
				const ws = db
					.select()
					.from(workspaces)
					.where(eq(workspaces.id, `ws${index}`))
					.get();
				const pr = ws?.pullRequestId
					? db
							.select()
							.from(schema.pullRequests)
							.where(eq(schema.pullRequests.id, ws.pullRequestId))
							.get()
					: null;
				const checks =
					b.pushedAt + CI_MS <= lastSweepAt ? "success" : "pending";
				return pr?.headSha === b.sha && pr.checksStatus === checks
					? []
					: [branch];
			});
		},
	};
}

const BUSY_FLEET: Fleet = {
	workspaces: 37,
	repos: 6,
	pushEveryMs: 15 * MINUTE,
	coreQuota: 5000,
};

describe("pull request runtime GitHub budget", () => {
	test("an hour of a 37-workspace, 6-repo fleet costs one query per repository per refresh", async () => {
		const sim = simulate(BUSY_FLEET, 60 * MINUTE);
		await sim.run();

		expect(sim.counts).toEqual({
			spawns: 188,
			restCharged: 0,
			restNotModified: 0,
			graphql: 188,
			rateLimited: 0,
		});
		expect(sim.staleWorkspaces(T0 + 55 * MINUTE)).toEqual([]);
	});

	test("a spent quota holds lookups until the reset instead of retrying each sweep", async () => {
		const sim = simulate({ ...BUSY_FLEET, coreQuota: 100 }, 60 * MINUTE);
		await sim.run();

		expect(sim.counts.rateLimited).toBeLessThanOrEqual(12);
	});
});
