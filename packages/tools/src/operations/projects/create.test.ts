import { describe, expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { projectsCreate } from "./create";

function context(onCreate: (input: unknown) => void): ToolContext {
	return {
		organizationId: "org-1",
		host: async () => ({
			project: {
				create: {
					mutate: async (input: unknown) => {
						onCreate(input);
						return { projectId: "p-1" };
					},
				},
			},
		}),
	} as unknown as ToolContext;
}

describe("projects_create", () => {
	test("clones into the parent directory", async () => {
		let created: unknown;
		await projectsCreate.run(
			{
				hostId: "host-1",
				name: "web",
				cloneUrl: "https://github.com/acme/web.git",
				parentDir: "/src",
			},
			context((input) => {
				created = input;
			}),
		);
		expect(created).toEqual({
			name: "web",
			mode: {
				kind: "clone",
				parentDir: "/src",
				url: "https://github.com/acme/web.git",
			},
		});
	});

	test("imports an existing repo", async () => {
		let created: unknown;
		await projectsCreate.run(
			{ hostId: "host-1", name: "web", repoPath: "/src/web" },
			context((input) => {
				created = input;
			}),
		);
		expect(created).toEqual({
			name: "web",
			mode: { kind: "importLocal", repoPath: "/src/web" },
		});
	});

	test("needs exactly one source", async () => {
		await expect(
			projectsCreate.run(
				{ hostId: "host-1", name: "web" },
				context(() => {}),
			),
		).rejects.toBeInstanceOf(ToolError);
	});
});
