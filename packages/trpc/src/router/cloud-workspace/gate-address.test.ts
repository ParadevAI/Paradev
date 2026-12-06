import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { signSandboxGateTicket } from "@superset/shared/sandbox/gate";
import { stub } from "../../../test/stub";
import { env } from "../../env";
import * as guards from "../../lib/cloud-guards";
import { userError } from "../../trpc";
import * as access from "./access";
import { gateAddress } from "./gate-address";
import * as wakeLock from "./wake-lock";

const WORKSPACE_ID = "3f1c2a90-2b1e-4c2e-9a1e-0c7e3f9d1a11";
const FAST = { pollMs: 1, timeoutMs: 50 };

let rows: { status: string; sandboxUrl: string | null }[] = [];
let member = true;
let waking = false;
stub(db.query.cloudWorkspaces, {
	findFirst: async () => ({
		id: WORKSPACE_ID,
		organizationId: "org-1",
		...(rows.length > 1 ? rows.shift() : rows[0]),
	}),
});
stub(guards, {
	assertMember: async () => {
		if (!member) {
			throw userError({ code: "FORBIDDEN", message: "no", i18nKey: "x" });
		}
	},
	assertCloudAccess: async () => {},
});
stub(access, { canOpenWorkspace: async () => true });
stub(wakeLock, { isWaking: async () => waking });

const ticket = () =>
	signSandboxGateTicket(env.SANDBOX_GATE_SECRET, {
		workspaceId: WORKSPACE_ID,
		port: 4879,
		userId: "user-1",
		exp: Math.floor(Date.now() / 1000) + 60,
	});

describe("gateAddress", () => {
	beforeEach(() => {
		member = true;
		waking = false;
	});

	test("waits for a box being made and returns its address", async () => {
		rows = [
			{ status: "provisioning", sandboxUrl: null },
			{ status: "provisioning", sandboxUrl: null },
			{ status: "awake", sandboxUrl: "https://box.test" },
		];
		expect(await gateAddress(await ticket(), FAST)).toEqual({
			target: "https://box.test",
		});
	});

	test("a box nobody is waking is asleep, and one still waking past the bound is too", async () => {
		rows = [{ status: "asleep", sandboxUrl: "https://box.test" }];
		expect(await gateAddress(await ticket(), FAST)).toBe("asleep");
		waking = true;
		rows = [{ status: "awake", sandboxUrl: "https://box.test" }];
		expect(await gateAddress(await ticket(), FAST)).toBe("asleep");
	});

	test("refuses a person who left the organization, and a ticket it did not sign", async () => {
		rows = [{ status: "awake", sandboxUrl: "https://box.test" }];
		member = false;
		expect(await gateAddress(await ticket(), FAST)).toBe("refused");
		expect(await gateAddress("not-a-ticket", FAST)).toBe("refused");
	});
});
