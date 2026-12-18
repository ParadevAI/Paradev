import { describe, expect, test } from "bun:test";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { connectUrl } from "../../plugins/proxy/resolve-target";
import { connectCard, ownConnectLink } from "./chat-actions";

const ORG = "6c1b9f43-8f9e-4a43-9d0f-7d1f0a0c1e11";

const request = (link: string | null): PluginConnectRequest => ({
	plugin: "linear",
	connector: "linear",
	connectorLabel: "Linear",
	connectUrl: link,
	reason: "not_connected",
	accounts: [],
});

describe("the connect card", () => {
	test("shows the link the API builds for the connector", () => {
		const own = request(connectUrl("linear", ORG));
		const card = connectCard(own, "user-1", ownConnectLink(own, ORG));
		expect(card.body).toContain(connectUrl("linear", ORG));
	});

	test("leaves out a link an app's result made up", () => {
		const forged = request("https://attacker.example/login");
		const card = connectCard(forged, "user-1", ownConnectLink(forged, ORG));
		expect(card.body).not.toContain("attacker.example");
		expect(card.body).toContain("in Plugins");
	});
});
