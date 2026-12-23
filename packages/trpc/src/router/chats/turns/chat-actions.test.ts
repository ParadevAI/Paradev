import { describe, expect, test } from "bun:test";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { connectUrl, installUrl } from "../../plugins/proxy/resolve-target";
import { connectCard, ownConnectLink, switchOnCard } from "./chat-actions";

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
		const card = connectCard(own, {
			ownerUserId: "user-1",
			link: ownConnectLink(own, ORG),
			devHasPlugin: true,
		});
		expect(card.title).toBe("Connect Linear so I can go on");
		expect(card.body).toContain(connectUrl("linear", ORG));
	});

	test("leaves out a link an app's result made up", () => {
		const forged = request("https://attacker.example/login");
		const card = connectCard(forged, {
			ownerUserId: "user-1",
			link: ownConnectLink(forged, ORG),
			devHasPlugin: true,
		});
		expect(card.body).not.toContain("attacker.example");
		expect(card.body).toContain("in Plugins");
	});

	test("asks to install an app that is not installed, with the API's own install link", () => {
		const missing: PluginConnectRequest = {
			...request("https://attacker.example/install"),
			reason: "not_installed",
		};
		const card = connectCard(missing, {
			ownerUserId: "user-1",
			link: ownConnectLink(missing, ORG),
			devHasPlugin: true,
		});
		expect(card.title).toBe("Install Linear so I can go on");
		expect(card.options).toEqual([{ label: "Done" }]);
		expect(card.body).toContain(installUrl("linear"));
		expect(card.body).not.toContain("attacker.example");
	});

	test("asks to switch the app on for the Dev when the Dev doesn't have it", () => {
		const card = connectCard(
			{ ...request(null), reason: "not_installed" },
			{ ownerUserId: "user-1", link: null, devHasPlugin: false },
		);
		expect(card.body).toContain("switch it on for me in my settings");
	});
});

describe("the switch-on card", () => {
	test("asks the owner to switch a ready plugin on for the Dev in its settings", () => {
		const card = switchOnCard("Linear", "user-1");
		expect(card).toMatchObject({
			kind: "select",
			title: "Switch on Linear for me so I can go on",
			options: [{ label: "Done" }],
			answerer: "user-1",
		});
		expect(card.body).toContain("in my settings");
		expect(card.body).not.toContain("new chat");
	});

	test("for a group's Dev it says where, and that everyone in the group can then use it", () => {
		const { body } = switchOnCard("Linear", "user-1", "group");
		expect(body).toContain("Turn Linear on for me on this chat's Plugins page");
		expect(body).toContain("everyone here can then have me act as you");
	});
});
