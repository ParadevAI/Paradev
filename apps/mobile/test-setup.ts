import { mock } from "bun:test";

const rows = new Map<string, string>();

mock.module("@react-native-async-storage/async-storage", () => ({
	default: {
		getItem: async (key: string) => rows.get(key) ?? null,
		setItem: async (key: string, value: string) => {
			rows.set(key, value);
		},
		removeItem: async (key: string) => {
			rows.delete(key);
		},
	},
}));
