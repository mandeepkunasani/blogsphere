/** Page metadata. React 19 hoists <title>, <meta> and <link> into <head>. */
export function Seo({ title, description, image, canonical, type = 'website', noindex }: { title?: string; description?: string; image?: string | null; canonical?: string; type?: string; noindex?: boolean }) {
  const full = title ? `${title} · BlogSphere` : 'BlogSphere — thoughtful writing on engineering, design and ideas';
  return (
    <>
      <title>{full}</title>
      {description && <meta name="description" content={description} />}
      {canonical && <link rel="canonical" href={canonical} />}
      {noindex && <meta name="robots" content="noindex" />}
      <meta property="og:title" content={title ?? 'BlogSphere'} />
      <meta property="og:type" content={type} />
      <meta property="og:site_name" content="BlogSphere" />
      {description && <meta property="og:description" content={description} />}
      {image && <meta property="og:image" content={image} />}
      <meta name="twitter:card" content={image ? 'summary_large_image' : 'summary'} />
    </>
  );
}
