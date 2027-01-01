import { expect, test } from "bun:test";
import { rememberedChat } from "./rememberedChat";

const workspace = { id: "w1", hostId: "mac", organizationId: "org" };
const tabs = (kind: "chat" | "terminal") => ({
	tabByWorkspace: { w1: "s1" },
	kindByWorkspace: { w1: kind },
	launchByWorkspace: {},
});
const online = () => "https://relay.test/hosts/mac";

test("a workspace left on a chat names that chat on its computer", () => {
	expect(rememberedChat(tabs("chat"), workspace, online)).toEqual({
		sessionId: "s1",
		host: { organizationId: "org", machineId: "mac" },
		hostUrl: "https://relay.test/hosts/mac",
	});
});

test("a terminal tab and a computer that is offline have nothing to load", () => {
	expect(rememberedChat(tabs("terminal"), workspace, online)).toBeNull();
	expect(rememberedChat(tabs("chat"), workspace, () => null)).toBeNull();
});
