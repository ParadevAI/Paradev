import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { initTRPC } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
	removeHostServiceSecret,
	setHostServiceSecret,
} from "renderer/lib/host-service-auth";
import superjson from "superjson";
import { NameSection } from "./NameSection";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const PROJECT_ID = "project-1";
const ORIGINAL_NAME = "Original";

let stopHost: (() => void) | undefined;

afterEach(() => {
	cleanup();
	stopHost?.();
	stopHost = undefined;
});

function startHost() {
	const updates: unknown[] = [];
	const t = initTRPC.create({ transformer: superjson });
	const router = t.router({
		project: t.router({
			update: t.procedure
				.input((input) => input)
				.mutation(({ input }) => {
					updates.push(input);
					return { id: PROJECT_ID, name: (input as { name: string }).name };
				}),
		}),
	});
	const server = Bun.serve({
		port: 0,
		hostname: "127.0.0.1",
		fetch: (request) =>
			fetchRequestHandler({
				endpoint: "/trpc",
				req: request,
				router,
				allowMethodOverride: true,
			}),
	});
	const url = `http://127.0.0.1:${server.port}`;
	setHostServiceSecret(url, "host-secret");
	stopHost = () => {
		removeHostServiceSecret(url);
		void server.stop(true);
	};
	return { updates, url };
}

function renderName(hostUrl: string) {
	const view = render(
		<NameSection
			projectId={PROJECT_ID}
			currentName={ORIGINAL_NAME}
			hostUrl={hostUrl}
			canRename
		/>,
	);
	const input = view.getByPlaceholderText("Project name") as HTMLInputElement;
	return { view, input };
}

function editName(input: HTMLInputElement, next: string) {
	input.focus();
	fireEvent.change(input, { target: { value: next } });
}

describe("NameSection", () => {
	test("saves a rename when Enter is pressed", async () => {
		const host = startHost();
		const { input } = renderName(host.url);

		editName(input, "Edited");
		fireEvent.keyDown(input, { key: "Enter" });

		await waitFor(() => {
			expect(host.updates).toEqual([{ projectId: PROJECT_ID, name: "Edited" }]);
		});
	});

	test("discards a rename when Escape is pressed", async () => {
		const host = startHost();
		const { input } = renderName(host.url);

		editName(input, "Edited");
		fireEvent.keyDown(input, { key: "Escape" });

		expect(input.value).toBe(ORIGINAL_NAME);

		editName(input, "Saved");
		fireEvent.keyDown(input, { key: "Enter" });

		await waitFor(() => {
			expect(host.updates).toEqual([{ projectId: PROJECT_ID, name: "Saved" }]);
		});
	});

	test("saves a rename when the field loses focus", async () => {
		const host = startHost();
		const { input } = renderName(host.url);

		editName(input, "Edited");
		fireEvent.blur(input);

		await waitFor(() => {
			expect(host.updates).toEqual([{ projectId: PROJECT_ID, name: "Edited" }]);
		});
	});
});
