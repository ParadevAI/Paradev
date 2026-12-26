import {
	defineConfig,
	defineDocs,
	frontmatterSchema,
	metaSchema,
} from "fumadocs-mdx/config";
import { z } from "zod";
import { gitLastModified } from "./src/lib/git-last-modified";
import { remarkBundledSkills } from "./src/lib/remark-bundled-skills";

// You can customise Zod schemas for frontmatter and `meta.json` here
// see https://fumadocs.dev/docs/mdx/collections
export const docs = defineDocs({
	dir: "content/docs",
	docs: {
		schema: frontmatterSchema.extend({
			pro: z.boolean().optional(),
			seoTitle: z.string().optional(),
		}),
		postprocess: {
			includeProcessedMarkdown: true,
		},
		lastModified: gitLastModified(),
	},
	meta: {
		schema: metaSchema,
	},
});

export default defineConfig({
	mdxOptions: {
		remarkPlugins: [remarkBundledSkills],
	},
});
