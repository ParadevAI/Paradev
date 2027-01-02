import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import type { useNavigate } from "@tanstack/react-router";
import { useNewWorkspaceDraftStore } from "renderer/stores/new-workspace-draft";
import {
	openNewSession,
	openNewWorkspace,
	openNewWorkspaceForLocalProject,
} from "./useOpenNewWorkspace";

const navigate = mock(() => Promise.resolve());
const MACHINE_ID = "this-machine";
const v2 = {
	machineId: MACHINE_ID,
	navigate: navigate as unknown as ReturnType<typeof useNavigate>,
};

function resetStores() {
	useNewWorkspaceDraftStore.getState().resetDraft();
}

beforeEach(() => {
	navigate.mockClear();
	resetStores();
});
afterEach(resetStores);

test("local project handoff pins this machine for that open and keeps the draft", () => {
	useNewWorkspaceDraftStore.getState().updateDraft({
		promptDraft: [{ type: "text", text: "Keep my prompt" }],
		checkout: "local",
	});
	openNewWorkspaceForLocalProject(v2, "new-project");
	expect(navigate).toHaveBeenCalledWith(
		expect.objectContaining({
			to: "/new-workspace",
			search: { projectId: "new-project", host: "this-machine" },
		}),
	);
	expect(useNewWorkspaceDraftStore.getState()).toMatchObject({
		selectedProjectId: "new-project",
		isSession: false,
		promptDraft: [{ type: "text", text: "Keep my prompt" }],
		checkout: "local",
	});
});

test("project handoff names no host, so the saved pick applies", () => {
	openNewWorkspace(v2, "project-a");
	expect(navigate).toHaveBeenCalledWith(
		expect.objectContaining({
			search: { projectId: "project-a", host: undefined },
		}),
	);
	expect(useNewWorkspaceDraftStore.getState().selectedProjectId).toBe(
		"project-a",
	);
});

test("a host the caller asks for goes in the URL", () => {
	openNewWorkspace(v2, "project-a", "cloud");
	expect(navigate).toHaveBeenCalledWith(
		expect.objectContaining({
			search: { projectId: "project-a", host: "cloud" },
		}),
	);
});

test("session handoff names no host and selects the session", () => {
	openNewSession(v2);
	expect(navigate).toHaveBeenCalledWith(
		expect.objectContaining({ search: { session: true } }),
	);
	expect(useNewWorkspaceDraftStore.getState().isSession).toBe(true);
});

test("session handoff re-selects the session when the URL already asks for it", () => {
	useNewWorkspaceDraftStore.getState().selectProject("project-a");
	openNewSession(v2);
	expect(useNewWorkspaceDraftStore.getState()).toMatchObject({
		isSession: true,
		selectedProjectId: null,
	});
});

test("a handoff with a repository lets the pick follow it to another host", () => {
	openNewWorkspace(v2, "stand-in", undefined, "thinkfiveable/hours");
	expect(useNewWorkspaceDraftStore.getState()).toMatchObject({
		selectedProjectId: "stand-in",
		selectedProjectRepository: "thinkfiveable/hours",
	});
});

test("a group handoff names the group, and a project handoff names none", () => {
	openNewWorkspace(v2, "project-a", undefined, undefined, "project-a:billing");
	expect(navigate).toHaveBeenLastCalledWith(
		expect.objectContaining({
			search: {
				projectId: "project-a",
				host: undefined,
				folder: "project-a:billing",
			},
		}),
	);
	openNewWorkspace(v2, "project-a");
	expect(navigate).toHaveBeenLastCalledWith(
		expect.objectContaining({
			search: { projectId: "project-a", host: undefined, folder: undefined },
		}),
	);
});

test("a Sessions group handoff keeps the session and names the group", () => {
	openNewSession(v2, "sessions:billing");
	expect(navigate).toHaveBeenCalledWith(
		expect.objectContaining({
			search: { session: true, folder: "sessions:billing" },
		}),
	);
});
