import { expect, test } from "bun:test";
import { isLinuxDoNotDisturbOn } from "./linux-do-not-disturb";

const answers = (byCommand: Record<string, string>) => (file: string) => {
	const answer = byCommand[file];
	return answer === undefined
		? Promise.reject(new Error(`${file} failed`))
		: Promise.resolve(answer);
};

test("GNOME: Do Not Disturb is on when banners are off", async () => {
	const gnome = (showBanners: string) =>
		isLinuxDoNotDisturbOn("ubuntu:GNOME", answers({ gsettings: showBanners }));
	expect(await gnome("false\n")).toBe(true);
	expect(await gnome("true\n")).toBe(false);
});

test("other desktops: on when the notification service is inhibited", async () => {
	const kde = (reply: string) =>
		isLinuxDoNotDisturbOn("KDE", answers({ gdbus: reply }));
	expect(await kde("(<true>,)\n")).toBe(true);
	expect(await kde("(<false>,)\n")).toBe(false);
});

test("a desktop that cannot answer reads as off", async () => {
	expect(await isLinuxDoNotDisturbOn("sway", answers({}))).toBe(false);
	expect(await isLinuxDoNotDisturbOn("GNOME", answers({}))).toBe(false);
});
