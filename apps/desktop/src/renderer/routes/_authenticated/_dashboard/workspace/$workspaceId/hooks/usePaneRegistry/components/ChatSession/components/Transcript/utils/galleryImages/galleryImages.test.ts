import { describe, expect, test } from "bun:test";
import type { TranscriptRow } from "../transcriptRows";
import { galleryImageId, galleryImages } from "./galleryImages";

const DIR = ".superset/attachments";

function userRow(id: string, text: string): TranscriptRow {
	return {
		kind: "item",
		key: `client-${id}`,
		groupStart: true,
		item: {
			id,
			kind: "user_message",
			clientId: `client-${id}`,
			startedAtMs: 0,
			content: [{ type: "text", text }],
		},
	};
}

function tool(id: string, paths: string[]) {
	return {
		id,
		kind: "tool_call" as const,
		startedAtMs: 0,
		title: "Read",
		toolName: "read_file",
		toolKind: "read" as const,
		status: "completed" as const,
		content: [],
		attachments: paths.map((path) => ({
			type: "image" as const,
			path,
			mimeType: "image/png",
		})),
	};
}

describe("galleryImages", () => {
	test("lists user and agent images in transcript order, across turns", () => {
		const rows: TranscriptRow[] = [
			userRow(
				"u1",
				`<attachment path="${DIR}/one.png" type="image/png" /> <attachment path="${DIR}/notes.pdf" type="application/pdf" /> look`,
			),
			{
				kind: "tool_run",
				key: "tools:t1:c1",
				groupStart: false,
				defaultCollapsed: true,
				steps: [],
				items: [
					tool("c1", [`${DIR}/two.png`]),
					tool("c2", [`${DIR}/two.png`, `${DIR}/three.png`]),
				],
			},
			{
				kind: "item",
				key: "a1",
				groupStart: false,
				item: {
					id: "a1",
					kind: "agent_message",
					startedAtMs: 0,
					text: "here",
					attachments: [
						{ type: "image", path: `${DIR}/four.jpg`, mimeType: "image/jpeg" },
						{ type: "sticker" },
					],
				},
			},
			userRow("u2", `<attachment path="${DIR}/five.png" type="image/png" />`),
			{
				kind: "outbox",
				key: "pending",
				groupStart: true,
				entry: {
					commandId: "cmd-1",
					clientId: "pending",
					state: "queued",
					attempts: 0,
					lastError: null,
					content: [
						{
							type: "text",
							text: `<attachment path="${DIR}/six.png" type="image/png" />`,
						},
					],
				},
			},
		];
		expect(galleryImages(rows)).toEqual([
			{
				id: galleryImageId("client-u1", `${DIR}/one.png`),
				path: `${DIR}/one.png`,
				mimeType: "image/png",
				filename: "one.png",
				alt: undefined,
			},
			{
				id: galleryImageId("c1", `${DIR}/two.png`),
				path: `${DIR}/two.png`,
				mimeType: "image/png",
				filename: "two.png",
				alt: undefined,
			},
			{
				id: galleryImageId("c2", `${DIR}/three.png`),
				path: `${DIR}/three.png`,
				mimeType: "image/png",
				filename: "three.png",
				alt: undefined,
			},
			{
				id: galleryImageId("a1", `${DIR}/four.jpg`),
				path: `${DIR}/four.jpg`,
				mimeType: "image/jpeg",
				filename: "four.jpg",
				alt: undefined,
			},
			{
				id: galleryImageId("client-u2", `${DIR}/five.png`),
				path: `${DIR}/five.png`,
				mimeType: "image/png",
				filename: "five.png",
				alt: undefined,
			},
			{
				id: galleryImageId("pending", `${DIR}/six.png`),
				path: `${DIR}/six.png`,
				mimeType: "image/png",
				filename: "six.png",
				alt: undefined,
			},
		]);
	});

	test("lists the parts a message attaches after its tagged images, skipping what the preview cannot show", () => {
		const part = (name: string, mimeType: string, sizeBytes: number) => ({
			type: "attachment" as const,
			fileId: `00000000-0000-4000-8000-${name.length.toString().padStart(12, "0")}`,
			name,
			mimeType,
			sizeBytes,
		});
		const shot = part("shot.png", "image/png", 2048);
		const scan = part("scan-600dpi.png", "image/png", 6 * 1024 * 1024);
		const rows: TranscriptRow[] = [
			{
				kind: "item",
				key: "client-u1",
				groupStart: true,
				item: {
					id: "u1",
					kind: "user_message",
					clientId: "client-u1",
					startedAtMs: 0,
					content: [
						shot,
						part("export.csv", "text/csv", 10),
						scan,
						part("poster.png", "image/png", 80 * 1024 * 1024),
						{
							type: "text",
							text: `<attachment path="${DIR}/one.png" type="image/png" />`,
						},
					],
				},
			},
		];
		const images = galleryImages(rows);
		expect(images.map((image) => image.filename)).toEqual([
			"one.png",
			"shot.png",
			"scan-600dpi.png",
		]);
		expect(
			images.slice(1).map((image) => ("part" in image ? image.part : null)),
		).toEqual([shot, scan]);
		expect(new Set(images.map((image) => image.id)).size).toBe(3);
	});

	test("skips rows without images and attachments that are not images", () => {
		const rows: TranscriptRow[] = [
			{
				kind: "working",
				key: "working:t1",
				groupStart: true,
				startedAtMs: 0,
				completedAtMs: 1,
				running: false,
				waiting: false,
				stopped: false,
			},
			userRow(
				"u1",
				`<attachment path="${DIR}/notes.pdf" type="application/pdf" />`,
			),
			userRow("u2", `<attachment path="${DIR}/untyped.png" />`),
			{
				kind: "turn_status",
				key: "status:t1",
				groupStart: false,
				turnId: "t1",
				status: "failed",
				error: undefined,
				latest: true,
			},
		];
		expect(galleryImages(rows)).toEqual([]);
	});
});
