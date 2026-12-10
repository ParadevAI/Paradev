import { describe, expect, it } from "bun:test";
import type { PortForward } from "shared/types";
import { selectPortsToPrompt } from "./selectPortsToPrompt";

const HOST = "https://gate.example/ws-1";

function port(n: number) {
	return { port: n, hostUrl: HOST, workspaceId: "ws-1" };
}

describe("selectPortsToPrompt", () => {
	it("offers each unforwarded port once", () => {
		const offered = new Set<string>();
		const findForward = () => null;
		expect(
			selectPortsToPrompt({ ports: [port(3000)], offered, findForward }),
		).toEqual([port(3000)]);
		expect(
			selectPortsToPrompt({
				ports: [port(3000), port(5173)],
				offered,
				findForward,
			}),
		).toEqual([port(5173)]);
	});

	it("skips a port that is already forwarded, and does not offer it later", () => {
		const offered = new Set<string>();
		const forward = { id: "x" } as PortForward;
		expect(
			selectPortsToPrompt({
				ports: [port(3000)],
				offered,
				findForward: () => forward,
			}),
		).toEqual([]);
		expect(
			selectPortsToPrompt({
				ports: [port(3000)],
				offered,
				findForward: () => null,
			}),
		).toEqual([]);
	});
});
