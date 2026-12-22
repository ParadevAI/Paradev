import { beforeEach, expect, test } from "bun:test";
import { runtimeForFlag } from "../loop-outside";
import { rememberedFlags } from "./remembered-flags";

const ORG = "6f1c2b8e-1d2a-4c55-9a3e-0b7f5d2c9e11";
const OTHER = "0b7f5d2c-1d2a-4c55-9a3e-6f1c2b8e9e11";
const MINUTE = 60_000;

let now: number;
let calls: string[];
let answer: () => Promise<boolean | undefined>;

const remembered = () =>
	rememberedFlags(
		{
			isFeatureEnabled: (_flag, distinctId) => {
				calls.push(distinctId);
				return answer();
			},
		},
		() => now,
	);
const never = () => new Promise<never>(() => {});
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
	now = 0;
	calls = [];
	answer = async () => true;
});

test("turns within five minutes ask PostHog once per organization", async () => {
	const flags = remembered();
	for (let turn = 0; turn < 30; turn++) {
		now = turn * 9_000;
		expect(await runtimeForFlag(flags, ORG)).toBe("function");
	}
	await runtimeForFlag(flags, OTHER);
	expect(calls).toEqual([ORG, OTHER]);
});

test("an old answer is given at once and read again behind the turn", async () => {
	const flags = remembered();
	await runtimeForFlag(flags, ORG);
	now = 5 * MINUTE;
	let reply = (_enabled: boolean) => {};
	answer = () =>
		new Promise((resolve) => {
			reply = resolve;
		});
	expect(await runtimeForFlag(flags, ORG)).toBe("function");
	expect(await runtimeForFlag(flags, ORG)).toBe("function");
	expect(calls).toHaveLength(2);
	reply(false);
	await settle();
	expect(await runtimeForFlag(flags, ORG)).toBe("box");
	expect(calls).toHaveLength(2);
});

test("while PostHog cannot be reached turns run in the box, and only the first waits for it", async () => {
	const flags = remembered();
	await runtimeForFlag(flags, ORG);
	now = 5 * MINUTE;
	answer = () => Promise.reject(new Error("offline"));
	await runtimeForFlag(flags, ORG);
	await settle();
	answer = never;
	expect(await runtimeForFlag(flags, ORG)).toBe("box");
	expect(await runtimeForFlag(flags, ORG)).toBe("box");
});

test("the turn after PostHog is back reads its answer", async () => {
	const flags = remembered();
	answer = async () => undefined;
	expect(await runtimeForFlag(flags, ORG)).toBe("box");
	answer = async () => true;
	expect(await runtimeForFlag(flags, ORG)).toBe("box");
	await settle();
	expect(await runtimeForFlag(flags, ORG)).toBe("function");
});
