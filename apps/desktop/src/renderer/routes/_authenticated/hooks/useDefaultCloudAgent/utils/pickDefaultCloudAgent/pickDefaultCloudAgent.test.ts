import { describe, expect, test } from "bun:test";
import { pickDefaultCloudAgent } from "./pickDefaultCloudAgent";

const WITH_PDEV = ["claude", "codex", "pdev"];

describe("pickDefaultCloudAgent", () => {
	test("starts a person with no account on pdev, when it is offered", () => {
		const person = { saved: null, withAccount: [] };
		expect(pickDefaultCloudAgent({ ...person, agentIds: WITH_PDEV })).toBe(
			"pdev",
		);
		expect(
			pickDefaultCloudAgent({ ...person, agentIds: ["claude", "codex"] }),
		).toBe("claude");
	});

	test("starts on an agent the person has an account for, and on the first while accounts load", () => {
		const pick = (withAccount: string[] | undefined) =>
			pickDefaultCloudAgent({ agentIds: WITH_PDEV, saved: null, withAccount });
		expect(pick(["codex"])).toBe("codex");
		expect(pick(["codex", "claude"])).toBe("claude");
		expect(pick(undefined)).toBe("claude");
	});

	test("keeps the last agent chosen when it is set up", () => {
		const person = { agentIds: WITH_PDEV, withAccount: ["claude", "codex"] };
		expect(pickDefaultCloudAgent({ ...person, saved: "codex" })).toBe("codex");
		expect(pickDefaultCloudAgent({ ...person, saved: "pdev" })).toBe("pdev");
	});

	test("leaves a last agent that is not set up, or not offered, for one that is", () => {
		const pick = (saved: string, withAccount: string[]) =>
			pickDefaultCloudAgent({ agentIds: WITH_PDEV, saved, withAccount });
		expect(pick("claude", [])).toBe("pdev");
		expect(pick("claude", ["codex"])).toBe("codex");
		expect(pick("host-agent", [])).toBe("pdev");
	});

	test("keeps the last agent chosen when nothing is set up", () => {
		expect(
			pickDefaultCloudAgent({
				agentIds: ["claude", "codex"],
				saved: "codex",
				withAccount: [],
			}),
		).toBe("codex");
	});

	test("keeps Grok when the person signs in inside the workspace", () => {
		expect(
			pickDefaultCloudAgent({
				agentIds: [...WITH_PDEV, "grok"],
				saved: "grok",
				withAccount: ["claude"],
			}),
		).toBe("grok");
	});
});
