import { beforeEach, expect, test } from "bun:test";
import { newThreadId } from "@superset/chats-sync";
import { keepChatDraft } from "../../utils/chatDrafts";
import { taskIdOfTab, taskTab, useThreadTabsStore } from "./threadTabsStore";

const store = () => useThreadTabsStore.getState();
const kept = () =>
	JSON.parse(localStorage.getItem("chat-thread-tabs") ?? "{}").state?.open;

beforeEach(() => useThreadTabsStore.setState({ open: {}, active: {} }));

test("closing the tab in front shows its neighbour, and the last one shows the main conversation", () => {
	for (const tab of ["a", "b", "c"]) store().openTab("me:chat", tab);
	store().showTab("me:chat", "b");
	store().closeTab("me:chat", "b");
	expect(store().active["me:chat"]).toBe("c");
	store().closeTab("me:chat", "c");
	expect(store().active["me:chat"]).toBe("a");
	store().closeTab("me:chat", "a");
	expect(store().active).toEqual({});
	expect(store().open).toEqual({});
});

test("closing a tab behind leaves the one in front", () => {
	for (const tab of ["a", "b"]) store().openTab("me:chat", tab);
	store().closeTab("me:chat", "a");
	expect(store().active["me:chat"]).toBe("b");
});

test("a new thread's tab becomes the thread's, and only then is kept", () => {
	const newId = newThreadId();
	store().openTab("me:chat", newId);
	expect(kept()).toEqual({});
	store().replaceTab(newId, "thread-1");
	expect(store().active["me:chat"]).toBe("thread-1");
	expect(kept()).toEqual({ "me:chat": ["thread-1"] });
});

test("the tab of a thread that is a task's becomes the task's one tab", () => {
	for (const tab of [taskTab("task-1"), "b", "thread-1"])
		store().openTab("me:chat", tab);
	store().replaceTab("thread-1", taskTab("task-1"));
	expect(store().open["me:chat"]).toEqual([taskTab("task-1"), "b"]);
	expect(store().active["me:chat"]).toBe(taskTab("task-1"));
});

test("the oldest tabs and the chats used longest ago are let go", () => {
	for (let tab = 0; tab < 25; tab++) store().openTab("me:busy", `t${tab}`);
	expect(store().open["me:busy"]).toHaveLength(20);
	expect(store().open["me:busy"]?.[0]).toBe("t5");
	for (let chat = 0; chat < 50; chat++) store().openTab(`me:${chat}`, "a");
	expect(Object.keys(store().open)).toHaveLength(50);
	expect(store().open["me:busy"]).toBeUndefined();
});

test("a tab with unsent words stays when there are too many", () => {
	for (let tab = 0; tab < 20; tab++) store().openTab("me:busy", `t${tab}`);
	for (const tab of ["t0", "t2"])
		keepChatDraft(tab, {
			segments: [{ type: "text", text: "unsent" }],
			attachments: [],
		});
	store().openTab("me:busy", "t20");
	store().openTab("me:busy", "t21");
	expect(store().open["me:busy"]?.slice(0, 3)).toEqual(["t0", "t2", "t4"]);
	for (const tab of ["t0", "t2"]) keepChatDraft(tab, null);
});

test("a task's tab names its task", () => {
	expect(taskIdOfTab(taskTab("task-1"))).toBe("task-1");
	expect(taskIdOfTab("thread-1")).toBeNull();
});
