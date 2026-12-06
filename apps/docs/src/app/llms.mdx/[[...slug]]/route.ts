import { getLLMText, source } from "@/lib/source";

export const revalidate = false;

const HEADERS = {
	"Content-Type": "text/markdown; charset=utf-8",
	"X-Robots-Tag": "noindex, nofollow",
	Vary: "Accept",
};

export async function GET(
	_req: Request,
	{ params }: RouteContext<"/llms.mdx/[[...slug]]">,
) {
	const { slug } = await params;
	const page = source.getPage(slug?.join("/") === "index" ? [] : slug);
	if (!page)
		return new Response("# Not found\n", { status: 404, headers: HEADERS });

	return new Response(await getLLMText(page), { headers: HEADERS });
}

export function generateStaticParams() {
	return source.generateParams();
}
