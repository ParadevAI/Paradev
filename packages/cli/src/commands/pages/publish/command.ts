import { readFileSync, statSync } from "node:fs";
import { basename, extname, resolve } from "node:path";
import { boolean, CLIError, positional, string } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { pagesPublish } from "@superset/tools/operations/pages/publish";
import { OFFERED_VISIBILITIES } from "@superset/trpc/page-schema";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { resolveWorkspaceId } from "../workspaceRef";
import {
	collectDirectoryPublish,
	type DirectoryAsset,
} from "./utils/collectDirectoryPublish";
import { publishResult } from "./utils/publishResult";
import { registerWatch, watchTerminalId } from "./utils/registerWatch";
import {
	EXTERNAL_ENTRY_PREFIX,
	externalEntryPath,
	resolveEntryPath,
} from "./utils/resolveEntryPath";
import { resolvePageId } from "./utils/resolvePageId";
import { assertDocumentFits, uploadAssets } from "./utils/upload";

export default command({
	description: "Publish an HTML file, or a directory of files, as a page",
	args: [
		positional("path")
			.required()
			.desc(
				"Path to the .html file, or a directory whose index.html is the page. Files the HTML references by relative path — images, CSS, fonts — are uploaded with it; unchanged ones are reused from the previous version",
			),
	],
	options: {
		title: string().desc("Page title (defaults to the file or directory name)"),
		description: string().desc("Short description"),
		label: string()
			.alias("l")
			.desc("What changed in this version, shown in the version history"),
		visibility: string().desc(
			`One of: ${OFFERED_VISIBILITIES.join(", ")} (new pages default to org)`,
		),
		page: string().desc(
			"Publish a new version of this page id, instead of resolving by workspace",
		),
		workspace: string().desc(
			"Workspace to publish into, by name or id (defaults to $SUPERSET_WORKSPACE_ID). Without one the page is still published, but only --page can version it later",
		),
		noWatch: boolean().desc(
			"Do not watch this page for new comments from this session",
		),
	},
	run: async ({ ctx, args, options }) => {
		const inputPath = resolve(process.cwd(), args.path as string);
		const stat = statSync(inputPath, { throwIfNoEntry: false });
		if (!stat) {
			throw new CLIError(`No such file or directory: ${args.path}`);
		}

		let entryFilePath = inputPath;
		let assets: DirectoryAsset[] = [];
		const isDirectory = stat.isDirectory();
		if (isDirectory) {
			try {
				({ entryFilePath, assets } = collectDirectoryPublish(inputPath));
			} catch (error) {
				throw new CLIError(
					error instanceof Error ? error.message : String(error),
					"A directory publish serves index.html as the page and every other file at its relative path",
				);
			}
		} else {
			if (!stat.isFile()) {
				throw new CLIError(`No such file: ${args.path}`);
			}
			if (extname(inputPath).toLowerCase() !== ".html") {
				throw new CLIError(
					"Only .html files can be published as a page",
					"Publish a single self-contained file, or a directory whose index.html references its assets by relative path",
				);
			}
		}
		if (
			options.visibility &&
			!OFFERED_VISIBILITIES.includes(options.visibility as never)
		) {
			throw new CLIError(
				`Invalid visibility: ${options.visibility}`,
				`Use one of: ${OFFERED_VISIBILITIES.join(", ")}`,
			);
		}

		const document = readFileSync(entryFilePath);
		const filename = basename(entryFilePath);

		const entryPath =
			resolveEntryPath({
				filePath: entryFilePath,
				workspacePath: readPublicEnv("WORKSPACE_PATH"),
			}) ??
			(isDirectory
				? `${EXTERNAL_ENTRY_PREFIX}${basename(inputPath)}/index.html`
				: externalEntryPath(entryFilePath));

		const workspaceRef = options.workspace ?? readPublicEnv("WORKSPACE_ID");
		const workspaceId = workspaceRef
			? await resolveWorkspaceId({
					value: workspaceRef,
					organizationId: ctx.config.organizationId,
					userJwt: ctx.bearer,
					api: ctx.api,
				})
			: undefined;
		const link = workspaceId ? { entryPath, workspaceId } : undefined;

		const title =
			options.title ??
			(isDirectory
				? basename(inputPath).replace(/[-_]+/g, " ").trim()
				: undefined);

		assertDocumentFits(document);
		let html: string;
		try {
			html = new TextDecoder("utf-8", { fatal: true }).decode(document);
		} catch {
			throw new CLIError(
				`${filename} is not UTF-8 text`,
				"Save the page as UTF-8 and publish it again",
			);
		}

		// Assets stage against a page, so a directory publish resolves or creates
		// one before uploading. A single-file publish still lets `publish` mint it.
		const target =
			assets.length > 0
				? await resolvePageId({
						api: ctx.api,
						explicitPageId: options.page,
						link,
						title,
					})
				: null;
		const pageId = target?.id ?? options.page;

		let uploaded = { uploaded: 0, reused: 0, warnings: [] as string[] };
		let page: Awaited<ReturnType<typeof ctx.api.page.publish.mutate>>;
		try {
			if (target) {
				uploaded = await uploadAssets({
					api: ctx.api,
					assets,
					pageId: target.id,
				});
			}
			const { data } = await runOperation(
				pagesPublish,
				{
					html,
					filename,
					...(pageId ? { pageId } : (link ?? {})),
					title: title || undefined,
					description: options.description,
					label: options.label,
					visibility: options.visibility as
						| (typeof OFFERED_VISIBILITIES)[number]
						| undefined,
				},
				createCliToolContext(ctx, { host: undefined, local: undefined }),
			);
			const { republish: _mcpHint, ...published } = data as typeof data & {
				republish?: string;
			};
			page = published;
		} catch (error) {
			if (target?.created && !link) {
				await ctx.api.page.delete
					.mutate({ id: target.id, onlyIfEmpty: true })
					.catch(() => {});
			}
			throw error;
		}

		const externalPath =
			link && entryPath.startsWith(EXTERNAL_ENTRY_PREFIX) && !options.page
				? entryPath
				: null;

		const unanchored = !page.linked && !options.page;

		const terminalId = watchTerminalId();
		const organizationId = ctx.config.organizationId;
		let watching = false;
		let watchNote: string | null = null;

		if (
			!options.noWatch &&
			workspaceId !== undefined &&
			terminalId !== undefined &&
			organizationId !== undefined
		) {
			try {
				await registerWatch({
					pageId: page.id,
					slug: page.slug,
					title: page.title,
					workspaceId,
					terminalId,
					organizationId,
					userJwt: ctx.bearer,
					api: ctx.api,
				});
				watching = true;
				watchNote = "Watching for comments — they will be sent to this session";
			} catch (error) {
				watchNote = `Not watching for comments: ${
					error instanceof Error ? error.message : "could not reach the host"
				}`;
			}
		}

		return publishResult({
			page,
			path: args.path as string,
			assets: uploaded,
			externalPath,
			unanchored,
			watching,
			watchNote,
		});
	},
});
