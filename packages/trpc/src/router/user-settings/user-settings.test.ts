import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";

let stored: Record<string, unknown> | undefined;
const upserts: Array<{ values: unknown; set: unknown }> = [];

stub(db.query.userSettings, { findFirst: async () => stored });
stub(db, {
	insert: () => ({
		values: (values: unknown) => ({
			onConflictDoUpdate: async ({ set }: { set: unknown }) => {
				upserts.push({ values, set });
				const { experimentalChat, cloudOnboarded, chatSendMode } = {
					...(values as Record<string, unknown>),
					...stored,
					...(set as Record<string, unknown>),
				};
				stored = { experimentalChat, cloudOnboarded, chatSendMode };
			},
		}),
	}),
});

const { userSettingsRouter } = await import("./user-settings");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const caller = createCallerFactory(
	createTRPCRouter({ userSettings: userSettingsRouter }),
)(
	createTRPCContext({
		session: { user: { id: "user-1" }, session: {} } as never,
		auth: {} as never,
		headers: new Headers(),
		sandboxCaller: null,
	}),
);

describe("userSettings", () => {
	test("an account without a row has Chat off, and update stores only what it was given", async () => {
		expect(await caller.userSettings.get()).toEqual({
			experimentalChat: false,
			cloudOnboarded: false,
			chatSendMode: "steer",
		});

		expect(
			await caller.userSettings.update({ experimentalChat: true }),
		).toEqual({
			experimentalChat: true,
			cloudOnboarded: false,
			chatSendMode: "steer",
		});
		expect(upserts).toEqual([
			{
				values: {
					experimentalChat: true,
					cloudOnboarded: false,
					chatSendMode: "steer",
					userId: "user-1",
				},
				set: { experimentalChat: true },
			},
		]);

		await caller.userSettings.update({});
		expect(upserts).toHaveLength(1);

		expect(await caller.userSettings.update({ chatSendMode: "queue" })).toEqual(
			{ experimentalChat: true, cloudOnboarded: false, chatSendMode: "queue" },
		);
		expect(upserts[1]?.set).toEqual({ chatSendMode: "queue" });
	});

	test("finishing cloud onboarding keeps the Chat settings", async () => {
		expect(await caller.userSettings.update({ cloudOnboarded: true })).toEqual({
			experimentalChat: true,
			cloudOnboarded: true,
			chatSendMode: "queue",
		});
		expect(upserts.at(-1)?.set).toEqual({ cloudOnboarded: true });
	});
});
