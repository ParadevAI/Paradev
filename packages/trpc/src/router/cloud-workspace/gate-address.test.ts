import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { signSandboxGateTicket } from "@superset/shared/sandbox/gate";
import { stub } from "../../../test/stub";
import { env } from "../../env";
import * as guards from "../../lib/cloud-guards";
import * as access from "./access";
import { gateAddress } from "./gate-address";

const WORKSPACE_ID = "3f1c2a90-2b1e-4c2e-9a1e-0c7e3f9d1a11";
let clock = 0;
const NO_WAIT = {
	deadlineMs: 2,
	now: () => clock,
	sleep: async () => {
		clock += 1;
	},
};

let rows: ({ status: string; sandboxUrl: string | null } | undefined)[] = [];
let member = true;
stub(db.query.cloudWorkspaces, {
	findFirst: async () => {
		const row = rows.length > 1 ? rows.shift() : rows[0];
		return row && { id: WORKSPACE_ID, organizationId: "org-1", ...row };
	},
});
stub(guards, { isMember: async () => member });
stub(access, { canOpenWorkspace: async () => true });

const ticket = (port = 4879) =>
	signSandboxGateTicket(env.SANDBOX_GATE_SECRET, {
		workspaceId: WORKSPACE_ID,
		port,
		userId: "user-1",
		exp: Math.floor(Date.now() / 1000) + 60,
	});

describe("gateAddress", () => {
	beforeEach(() => {
		member = true;
		clock = 0;
	});

	test("holds a box being made until it is awake, and past the bound says it is still being made", async () => {
		rows = [
			{ status: "provisioning", sandboxUrl: null },
			{ status: "awake", sandboxUrl: "https://box.test" },
		];
		expect(await gateAddress(await ticket(), NO_WAIT)).toEqual({
			target: "https://box.test",
		});
		rows = [{ status: "provisioning", sandboxUrl: null }];
		expect(await gateAddress(await ticket(), NO_WAIT)).toBe("provisioning");
	});

	test("an asleep box is asleep at once, and a failed row or one it does not have is unknown", async () => {
		rows = [{ status: "asleep", sandboxUrl: "https://box.test" }];
		expect(
			await gateAddress(await ticket(), {
				sleep: async () => {
					throw new Error("held an asleep box");
				},
			}),
		).toBe("asleep");
		rows = [{ status: "failed", sandboxUrl: null }];
		expect(await gateAddress(await ticket(), NO_WAIT)).toBe("unknown");
		rows = [undefined];
		expect(await gateAddress(await ticket(), NO_WAIT)).toBe("unknown");
	});

	test("refuses a person who left the organization, another port, and a ticket it did not sign", async () => {
		rows = [{ status: "awake", sandboxUrl: "https://box.test" }];
		member = false;
		expect(await gateAddress(await ticket(), NO_WAIT)).toBe("refused");
		member = true;
		expect(await gateAddress(await ticket(3000), NO_WAIT)).toBe("refused");
		expect(await gateAddress("not-a-ticket", NO_WAIT)).toBe("refused");
	});
});
