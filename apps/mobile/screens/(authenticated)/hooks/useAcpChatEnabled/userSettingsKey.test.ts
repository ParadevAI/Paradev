import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { updateCachedUserSettings, userSettingsKey } from "./userSettingsKey";

test("a settings save that finishes after logout cannot change the next account's launch mode", async () => {
	const client = new QueryClient();
	const first = userSettingsKey("first");
	const second = userSettingsKey("second");
	const settings = {
		experimentalChat: true,
		cloudOnboarded: true,
		chatSendMode: "queue" as const,
	};
	const saved = Promise.withResolvers<typeof settings>();
	client.setQueryData(first, { experimentalChat: false });
	const mutation = client.getMutationCache().build(client, {
		mutationFn: () => saved.promise,
		onSuccess: (data) => updateCachedUserSettings(client, "first", data),
	});
	const saving = mutation.execute(undefined);
	client.clear();
	client.setQueryData(second, { experimentalChat: false });
	saved.resolve(settings);
	await saving;
	expect(client.getQueryData(first)).toBeUndefined();
	expect(client.getQueryData(second)).toEqual({ experimentalChat: false });
});
