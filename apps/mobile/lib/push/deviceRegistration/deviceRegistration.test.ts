import { expect, test } from "bun:test";
import { createDeviceRegistration } from "./deviceRegistration";

const details = {
	userId: "u1",
	sessionId: "s1",
	locale: "en",
	followedWorkspaceIds: [],
};

function harness({
	register = async () => {},
	unregister = async () => {},
	getToken,
}: {
	register?: () => Promise<unknown>;
	unregister?: () => Promise<unknown>;
	getToken?: () => Promise<string> | undefined;
} = {}) {
	const calls: string[] = [];
	const phone = { allowed: true, token: "t1", now: 0 };
	const state = {
		wanted: true as boolean | null,
		deviceId: "d1",
		registered: false,
		setRegistered: (registered: boolean) => {
			state.registered = registered;
		},
	};
	const device = createDeviceRegistration({
		notifications: {
			isAllowed: async () => phone.allowed,
			getToken: () => getToken?.() ?? Promise.resolve(phone.token),
			unregister: async () => {
				calls.push("phone unregister");
			},
		},
		api: {
			register: async ({ token }) => {
				await register();
				calls.push(`register ${token}`);
			},
			unregister: async () => {
				await unregister();
				calls.push("unregister");
			},
		},
		store: { getState: () => state },
		now: () => phone.now,
		signOutBudgetMs: 5,
	});
	return { calls, phone, state, device };
}

test("registers once, then again for a new token, another account, or a day later", async () => {
	const { calls, phone, device } = harness();
	await device.sync(details);
	await device.sync(details);
	expect(calls).toEqual(["register t1"]);
	phone.token = "t2";
	await device.sync(details);
	await device.sync({ ...details, userId: "u2" });
	phone.now = 25 * 60 * 60 * 1000;
	await device.sync({ ...details, userId: "u2" });
	expect(calls.slice(1)).toEqual(["register t2", "register t2", "register t2"]);
});

test("an unanswered prompt registers nothing; the toggle and a revoked permission both unregister", async () => {
	const { calls, phone, state, device } = harness();
	state.wanted = null;
	await device.sync(details);
	expect(calls).toEqual([]);
	state.wanted = true;
	await device.sync(details);
	state.wanted = false;
	await device.sync(details);
	state.wanted = true;
	await device.sync(details);
	phone.allowed = false;
	await device.sync(details);
	await device.sync(details);
	expect(calls).toEqual([
		"register t1",
		"unregister",
		"register t1",
		"unregister",
	]);
});

test("turning push off offline is tried again on the next sync", async () => {
	let online = false;
	const { calls, state, device } = harness({
		unregister: async () => {
			if (!online) throw new Error("offline");
		},
	});
	await device.sync(details);
	state.wanted = false;
	await expect(device.sync(details)).rejects.toThrow("offline");
	online = true;
	await device.sync(details);
	expect(calls).toEqual(["register t1", "unregister"]);
});

test("sign-out waits for a register in flight, then removes the phone", async () => {
	let started = () => {};
	const registering = new Promise<void>((resolve) => {
		started = resolve;
	});
	const { calls, device } = harness({ register: async () => started() });
	void device.sync(details);
	await registering;
	await device.signOut();
	expect(calls[0]).toBe("register t1");
	expect(calls.slice(1).sort()).toEqual(["phone unregister", "unregister"]);
});

test("sign-out does not hang on an API that never answers, and the phone still stops", async () => {
	const { calls, device } = harness({
		unregister: () => new Promise(() => {}),
	});
	await device.sync(details);
	await device.signOut();
	expect(calls).toEqual(["register t1", "phone unregister"]);
});

test("a sync that a sign-out sets off cannot put the phone back; the next sign-in can", async () => {
	const { calls, device } = harness();
	await device.sync(details);
	const leaving = device.signOut();
	await device.sync(details);
	await leaving;
	await device.sync(details);
	expect(calls.filter((call) => call.startsWith("register"))).toHaveLength(1);
	await device.sync({ ...details, sessionId: "s2" });
	expect(calls.at(-1)).toBe("register t1");
});

test("a token request that never answers holds up neither the toggle nor sign-out", async () => {
	let isStuck = false;
	const { calls, state, device } = harness({
		getToken: () => (isStuck ? new Promise(() => {}) : undefined),
	});
	await device.sync(details);
	isStuck = true;
	void device.sync(details);
	state.wanted = false;
	await device.sync(details);
	expect(calls).toEqual(["register t1", "unregister"]);
	state.wanted = true;
	isStuck = false;
	await device.sync(details);
	isStuck = true;
	void device.sync(details);
	await device.signOut();
	expect(calls.slice(3).sort()).toEqual(["phone unregister", "unregister"]);
});
