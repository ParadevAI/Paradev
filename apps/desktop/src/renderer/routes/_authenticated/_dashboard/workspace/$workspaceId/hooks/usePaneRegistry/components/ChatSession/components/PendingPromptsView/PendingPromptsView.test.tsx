import { afterEach, expect, test } from "bun:test";
import { workspaceTrpc } from "@superset/workspace-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	waitFor,
	within,
} from "@testing-library/react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { ChatPaneActionsProvider } from "../../providers/ChatPaneActionsProvider";
import { attachmentSourceKey } from "../../utils/attachmentSource";
import { PendingPromptsView } from "./PendingPromptsView";

afterEach(cleanup);

test("a prompt shown above a status line is laid out as the delivered row, not as sending", () => {
	const view = render(
		<PendingPromptsView
			prompts={[[{ type: "text", text: "Fix the login bug" }]]}
			status={<span>Starting</span>}
		/>,
	);
	expect(view.queryByText("Sending")).toBeNull();
	expect(view.getByLabelText("Copy message")).toBeTruthy();
});

test("an image attached to a pending prompt opens in the preview", async () => {
	const part = {
		type: "attachment" as const,
		fileId: "8c1f6f8e-3a2b-4c5d-9e0f-112233445566",
		name: "shot.png",
		mimeType: "image/png",
		sizeBytes: 8,
	};
	const src = `data:image/png;base64,${btoa("storage")}`;
	const queryClient = new QueryClient();
	queryClient.setQueryData(attachmentSourceKey(part), src);
	const view = render(
		<electronTrpc.Provider
			client={electronTrpc.createClient({ links: [] })}
			queryClient={new QueryClient()}
		>
			<workspaceTrpc.Provider
				client={workspaceTrpc.createClient({ links: [] })}
				queryClient={queryClient}
			>
				<QueryClientProvider client={queryClient}>
					<ChatPaneActionsProvider workspaceId="ws">
						<PendingPromptsView
							prompts={[[part, { type: "text", text: "Match this" }]]}
							status={<span>Starting</span>}
						/>
					</ChatPaneActionsProvider>
				</QueryClientProvider>
			</workspaceTrpc.Provider>
		</electronTrpc.Provider>,
	);
	fireEvent.click(view.getByRole("button", { name: "Preview shot.png" }));
	await waitFor(() =>
		expect(
			within(view.getByRole("dialog")).getByRole("img").getAttribute("src"),
		).toBe(src),
	);
});
