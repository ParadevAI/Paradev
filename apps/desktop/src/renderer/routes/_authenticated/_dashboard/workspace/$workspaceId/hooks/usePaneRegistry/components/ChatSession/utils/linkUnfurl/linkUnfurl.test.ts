import { describe, expect, test } from "bun:test";
import { unfurlLink } from "./linkUnfurl";

const WEB = "https://app.superset.sh";

describe("unfurlLink", () => {
	test.each([
		[
			"https://mail.google.com/mail/u/0/#drafts/abc",
			{ icon: { kind: "plugin", name: "gmail" } },
		],
		[
			"https://github.com/superset-sh/superset/pull/8298",
			{
				icon: { kind: "plugin", name: "github" },
				label: "superset-sh/superset#8298",
			},
		],
		[
			"https://linear.app/superset-sh/issue/SUPER-2617/create-a-mechanism",
			{ icon: { kind: "plugin", name: "linear" }, label: "SUPER-2617" },
		],
		[
			"https://docs.google.com/spreadsheets/d/1/edit",
			{ icon: { kind: "plugin", name: "google-sheets" } },
		],
		[
			"https://developers.beeper.com/desktop-api/mcp/",
			{ icon: { kind: "plugin", name: "beeper" } },
		],
		[
			"https://acme.slack.com/archives/C1/p2",
			{ icon: { kind: "plugin", name: "slack" } },
		],
		[
			"https://dash.cloudflare.com/abc123/workers/overview",
			{ icon: { kind: "plugin", name: "cloudflare" } },
		],
		[
			"https://dashboard.clerk.com/apps/app_example/instances/ins_example/users",
			{ icon: { kind: "plugin", name: "clerk" } },
		],
		[
			"https://miro.com/app/board/uXjVExample=/",
			{ icon: { kind: "plugin", name: "miro" } },
		],
		[
			"https://app.attio.com/acme/company/3f1c2b7e-0000-4000-8000-000000000000/overview",
			{ icon: { kind: "plugin", name: "attio" } },
		],
		[
			"https://app.launchdarkly.com/projects/default/flags/new-checkout/targeting?env=production",
			{ icon: { kind: "plugin", name: "launchdarkly" } },
		],
		[
			"https://huggingface.co/acme/demo-model-0.5B",
			{ icon: { kind: "plugin", name: "huggingface" } },
		],
		[
			"https://hf.co/datasets/acme/demo-data",
			{ icon: { kind: "plugin", name: "huggingface" } },
		],
		[
			"https://huggingface.co/acme/demo-model/resolve/main/config.json",
			{
				icon: { kind: "plugin", name: "huggingface" },
				label: "config.json",
			},
		],
		[
			"https://huggingface.co/datasets/acme/demo-data/blob/main/data/train.parquet",
			{
				icon: { kind: "plugin", name: "huggingface" },
				label: "train.parquet",
			},
		],
		[
			"https://huggingface.co/front/assets/logo.svg",
			{
				icon: { kind: "plugin", name: "huggingface" },
				label: "logo.svg",
			},
		],
		[
			"https://huggingface.co/avatars/0000000000000000.svg",
			{
				icon: { kind: "plugin", name: "huggingface" },
				label: "0000000000000000.svg",
			},
		],
		[
			"https://huggingface.co/datasets/front/demo.base",
			{ icon: { kind: "plugin", name: "huggingface" } },
		],
		[
			"https://huggingface.co/spaces/acme/demo-0.5B",
			{ icon: { kind: "plugin", name: "huggingface" } },
		],
		[
			"https://acme-demo-space.hf.space/assets/logo.svg",
			{
				icon: { kind: "plugin", name: "huggingface" },
				label: "logo.svg",
			},
		],
		[
			"https://acme-demo-space.hf.space/",
			{ icon: { kind: "plugin", name: "huggingface" } },
		],
		[
			"https://serpapi.com/google-search-api",
			{ icon: { kind: "plugin", name: "serpapi" } },
		],
		[
			"https://app.netlify.com/projects/example-site/deploys",
			{ icon: { kind: "plugin", name: "netlify" } },
		],
		[
			"https://app.apollo.io/#/contacts/0123456789abcdef01234567",
			{ icon: { kind: "plugin", name: "apollo" } },
		],
		[
			"https://app.amplitude.com/analytics/example-org/chart/abc12345",
			{ icon: { kind: "plugin", name: "amplitude" } },
		],
		["https://www.apollographql.com/docs", null],
		[
			"https://railway.com/project/00000000-0000-4000-8000-000000000001",
			{ icon: { kind: "plugin", name: "railway" } },
		],
		["https://example-app.up.railway.app/about", null],
		[
			"https://www.sanity.io/manage/project/abcd1234",
			{ icon: { kind: "plugin", name: "sanity" } },
		],
		[
			"https://example-studio.sanity.studio/structure/article",
			{ icon: { kind: "plugin", name: "sanity" } },
		],
		[
			"https://cdn.sanity.io/files/abcd1234/production/asset.pdf",
			{ icon: { kind: "file", fileName: "asset.pdf" }, label: "asset.pdf" },
		],
		["https://example-site.netlify.app/about", null],
		[
			"https://acme.monday.com/boards/1234567890/pulses/9876543210",
			{ icon: { kind: "plugin", name: "monday" } },
		],
		[
			"https://example.com/files/Side%20Letter.pdf",
			{
				icon: { kind: "file", fileName: "Side Letter.pdf" },
				label: "Side Letter.pdf",
			},
		],
		[
			"https://app.superset.sh/page/plugin-page-xy56xt",
			{
				icon: { kind: "plugin", name: "superset" },
				label: "plugin-page-xy56xt",
			},
		],
		[
			"https://example-site.design.webflow.com/?pageId=0000",
			{ icon: { kind: "plugin", name: "webflow" } },
		],
		[
			"https://www.postman.com/acme/public-workspace/collection/00000000-0000-4000-8000-000000000000",
			{ icon: { kind: "plugin", name: "postman" } },
		],
		[
			"https://acme.postman.co/workspace/00000000-0000-4000-8000-000000000000",
			{ icon: { kind: "plugin", name: "postman" } },
		],
		[
			"https://documenter.getpostman.com/view/12345678/example",
			{ icon: { kind: "plugin", name: "postman" } },
		],
		["https://00000000.mock.pstmn.io/customers", null],
		[
			"https://app.superset.sh/environments/e1",
			{ icon: { kind: "environment" } },
		],
	])("%s", (href, expected) => {
		expect(unfurlLink(href, false, WEB)).toEqual(expected as never);
	});

	test("unfurls a local file path by its name", () => {
		expect(unfurlLink("/tmp/out/report.pdf", true, WEB)).toEqual({
			icon: { kind: "file", fileName: "report.pdf" },
			label: "report.pdf",
		});
	});

	test.each([
		["src/app.ts:12", "app.ts", "app.ts:12"],
		["app.ts:12:4", "app.ts", "app.ts:12:4"],
		["/Users/me/x.ts#L3", "x.ts", "x.ts#L3"],
		["src/app.ts#L12-L20", "app.ts", "app.ts#L12-L20"],
	])("counts %s as a file and keeps its line position", (href, fileName, label) => {
		expect(unfurlLink(href, true, WEB)).toEqual({
			icon: { kind: "file", fileName },
			label,
		});
	});

	test("does not take a dot directory for a file", () => {
		expect(unfurlLink(".git/", true, WEB)).toBe(null);
		expect(unfurlLink("repo/.github", true, WEB)).toBe(null);
	});

	test("does not take a version number for a file extension", () => {
		expect(unfurlLink("https://example.com/releases/1.34.0", false, WEB)).toBe(
			null,
		);
		expect(unfurlLink("https://example.com/a/clip.mp4", false, WEB)).toEqual({
			icon: { kind: "file", fileName: "clip.mp4" },
			label: "clip.mp4",
		});
		expect(unfurlLink("/tmp/backup.7z", true, WEB)?.label).toBe("backup.7z");
	});

	test("leaves plain web pages and other schemes alone", () => {
		expect(unfurlLink("https://example.com/docs/intro.html", false, WEB)).toBe(
			null,
		);
		expect(unfurlLink("https://example.com/", false, WEB)).toBe(null);
		expect(unfurlLink("mailto:a@b.co", false, WEB)).toBe(null);
		expect(unfurlLink("https://github.com.evil.io/x", false, WEB)).toBe(null);
	});
});
