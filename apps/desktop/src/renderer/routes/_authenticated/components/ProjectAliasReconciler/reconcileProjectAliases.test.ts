import { describe, expect, it } from "bun:test";
import {
	reconcileProjectAliases,
	resolveProjectAliases,
} from "./reconcileProjectAliases";

function collection<T>(key: (row: T) => string, rows: T[]) {
	const data = new Map(rows.map((row) => [key(row), structuredClone(row)]));
	return {
		get: (id: string) => data.get(id),
		values: () => data.values(),
		insert: (row: T) => data.set(key(row), structuredClone(row)),
		update: (id: string, update: (draft: T) => void) => {
			const row = data.get(id);
			if (row) update(row);
		},
		delete: (id: string) => data.delete(id),
	};
}

describe("reconcileProjectAliases", () => {
	it("preserves desktop settings and keeps existing target placement", () => {
		const collections = {
			sidebarProjects: collection(
				(row) => row.projectId,
				[
					{ projectId: "old", tabOrder: 1 },
					{ projectId: "new", tabOrder: 2 },
				],
			),
			sidebarSections: collection(
				(row) => row.sectionId,
				[
					{ sectionId: "old:work", projectId: "old", name: "Work" },
					{ sectionId: "legacy", projectId: "old", name: "Legacy" },
				],
			),
			workspaceLocalState: collection(
				(row) => row.workspaceId,
				[
					{
						workspaceId: "ws",
						sidebarState: { projectId: "old", sectionId: "old:work" },
					},
				],
			),
			terminalPresets: collection(
				(row) => row.id,
				[{ id: "preset", projectIds: ["old", "new", "other"] }],
			),
			failedWorkspaceCreates: collection(
				(row) => row.id,
				[{ id: "failed", input: { projectId: "old" } }],
			),
			userPreferences: collection(
				(row) => row.id,
				[
					{
						id: "preferences",
						hiddenTagFolders: { old: ["work"], new: ["personal"] } as Record<
							string,
							string[]
						>,
					},
				],
			),
		};
		const aliases = new Map([["old", "new"]]);
		const input = collections as unknown as Parameters<
			typeof reconcileProjectAliases
		>[0];
		reconcileProjectAliases(input, aliases);
		reconcileProjectAliases(input, aliases);
		expect(collections.sidebarProjects.get("old")).toBeUndefined();
		expect(collections.sidebarProjects.get("new")?.tabOrder).toBe(2);
		expect(collections.sidebarSections.get("new:work")?.name).toBe("Work");
		expect(collections.sidebarSections.get("legacy")?.projectId).toBe("new");
		expect(collections.workspaceLocalState.get("ws")?.sidebarState).toEqual({
			projectId: "new",
			sectionId: "new:work",
		});
		expect(
			collections.failedWorkspaceCreates.get("failed")?.input.projectId,
		).toBe("new");
		expect(collections.terminalPresets.get("preset")?.projectIds).toEqual([
			"new",
			"other",
		]);
		expect(
			collections.userPreferences.get("preferences")?.hiddenTagFolders,
		).toEqual({ new: ["personal", "work"] });
	});
});

it("does not reconcile identities that still exist or have conflicting targets", () => {
	expect(
		resolveProjectAliases(
			[
				{ oldId: "ok", projectId: "new" },
				{ oldId: "present", projectId: "new" },
				{ oldId: "conflict", projectId: "new" },
				{ oldId: "conflict", projectId: "other" },
				{ oldId: "missing", projectId: "absent" },
			],
			new Set(["new", "other", "present"]),
		),
	).toEqual(new Map([["ok", "new"]]));
});
