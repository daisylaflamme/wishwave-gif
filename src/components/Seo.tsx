import { Helmet } from "react-helmet-async";
import { OG_IMAGE, ROUTES, type RouteKey } from "@/lib/seo";
import { siteUrl } from "@/lib/site";

/**
 * Title, description, canonical, Open Graph / Twitter tags and robots for one
 * page, from the ROUTES table in src/lib/seo.ts. The matching static tags in
 * index.html carry data-rh="true", so Helmet replaces them instead of adding
 * duplicates.
 */
export function Seo({ page }: { page: RouteKey }) {
  const route = ROUTES[page];
  const url = route.path ? siteUrl(route.path) : null;
  const image = siteUrl(OG_IMAGE.path);
  return (
    <Helmet>
      <title>{route.title}</title>
      <meta name="description" content={route.description} />
      {url && <link rel="canonical" href={url} />}
      {!route.indexable && <meta name="robots" content="noindex" />}
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="GifSpark" />
      <meta property="og:title" content={route.title} />
      <meta property="og:description" content={route.description} />
      {url && <meta property="og:url" content={url} />}
      <meta property="og:image" content={image} />
      <meta property="og:image:type" content={OG_IMAGE.type} />
      <meta property="og:image:width" content={String(OG_IMAGE.width)} />
      <meta property="og:image:height" content={String(OG_IMAGE.height)} />
      <meta property="og:image:alt" content={OG_IMAGE.alt} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={route.title} />
      <meta name="twitter:description" content={route.description} />
      <meta name="twitter:image" content={image} />
    </Helmet>
  );
}
