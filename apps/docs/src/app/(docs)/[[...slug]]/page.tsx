import { BRAND } from "@superset/shared/brand";
import { COMPANY } from "@superset/shared/constants";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sections } from "@/app/(docs)/components/Sidebar/components/SidebarContent";
import { getPageImage, source } from "@/lib/source";
import { getMDXComponents } from "@/mdx-components";
import { buildBreadcrumbs, DocsJsonLd } from "./components/DocsJsonLd";
import {
	DocsBody,
	DocsDescription,
	DocsPage,
	DocsTitle,
} from "./components/DocsPageLayout";
import { LLMCopyButton, ViewOptions } from "./components/PageActions";

export default async function Page(props: PageProps<"/[[...slug]]">) {
	const params = await props.params;
	const page = source.getPage(params.slug);
	if (!page) notFound();

	const MDX = page.data.body;
	const section = sections.find((s) =>
		s.items.some((item) => item.href === page.url),
	);
	const markdownUrl = page.url === "/" ? "/index.mdx" : `${page.url}.mdx`;
	const breadcrumbs = buildBreadcrumbs({
		baseUrl: COMPANY.DOCS_URL,
		homeName: `${BRAND.NAME} Docs`,
		pageUrl: page.url,
		titleOf: (url) =>
			source.getPage(url.split("/").filter(Boolean))?.data.title,
	});

	return (
		<DocsPage
			toc={page.data.toc}
			full={page.data.full}
			tableOfContent={{
				header: <div className="w-10 h-4"></div>,
			}}
			editOnGithub={{
				owner: "paradevai",
				repo: "paradev",
				path: `apps/docs/content/docs/${page.path}`,
			}}
		>
			<DocsJsonLd
				title={page.data.seoTitle ?? page.data.title}
				description={page.data.description}
				url={`${COMPANY.DOCS_URL}${page.url}`}
				image={`${COMPANY.DOCS_URL}${getPageImage(page).url}`}
				dateModified={page.data.lastModified}
				breadcrumbs={breadcrumbs}
			/>
			{section ? (
				<p className="-mb-4 text-xs font-semibold uppercase tracking-wider text-brand-dark dark:text-brand-light">
					{section.title}
				</p>
			) : null}
			<DocsTitle>
				<span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
					<span>{page.data.title}</span>
					{page.data.pro ? (
						<span className="rounded-sm border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-primary align-middle">
							Pro
						</span>
					) : null}
				</span>
			</DocsTitle>
			<DocsDescription>{page.data.description}</DocsDescription>
			<div className="flex flex-row gap-2 items-center border-b pb-3">
				<LLMCopyButton markdownUrl={markdownUrl} />
				<ViewOptions
					markdownUrl={markdownUrl}
					githubUrl={`https://github.com/paradevai/paradev/blob/main/apps/docs/content/docs/${page.path}`}
				/>
			</div>
			<DocsBody>
				<MDX components={getMDXComponents()} />
			</DocsBody>
		</DocsPage>
	);
}

export async function generateStaticParams() {
	return source.generateParams();
}

export async function generateMetadata(
	props: PageProps<"/[[...slug]]">,
): Promise<Metadata> {
	const params = await props.params;
	const page = source.getPage(params.slug);
	if (!page) notFound();

	const pageImage = getPageImage(page).url;

	return {
		title: page.data.seoTitle ?? page.data.title,
		description: page.data.description,
		alternates: {
			canonical: page.url,
			types: {
				"text/markdown": page.url === "/" ? "/index.md" : `${page.url}.md`,
			},
		},
		openGraph: {
			title: page.data.title,
			description: page.data.description,
			images: [pageImage],
		},
		twitter: {
			card: "summary_large_image",
			title: page.data.title,
			description: page.data.description,
			images: [pageImage],
		},
	};
}
