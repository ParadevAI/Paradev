import { expect, test } from "bun:test";
import { useNewSessionPreferencesStore } from "./newSessionPreferencesStore";

const read = () => useNewSessionPreferencesStore.getState();

test("each environment keeps its own size, and null forgets it", () => {
	read().setMachineSize("env-api", "large");
	read().setMachineSize("env-web", "small");
	expect(read().machineSizeByEnvironment).toEqual({
		"env-api": "large",
		"env-web": "small",
	});

	read().setMachineSize("env-api", null);
	expect(read().machineSizeByEnvironment).toEqual({ "env-web": "small" });
});

test("another environment starts on its own default branch", () => {
	read().setBaseBranch("release/2.0");
	read().setEnvironment("acme/web", "env-web");
	expect(read().baseBranch).toBeNull();
});

test("the size and the environment are saved, the branch is not", () => {
	read().setBaseBranch("release/2.0");
	const saved = useNewSessionPreferencesStore.persist
		.getOptions()
		.partialize?.(read());
	expect(saved).toHaveProperty("machineSizeByEnvironment");
	expect(saved).toHaveProperty("environmentByProject");
	expect(saved).not.toHaveProperty("baseBranch");
});
