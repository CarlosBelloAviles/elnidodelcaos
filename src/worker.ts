/// <reference types="@cloudflare/workers-types" />

interface Env {
  ASSETS: Fetcher;
  SUPABASE_URL: string;
  SUPABASE_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

interface ProductSEO {
  name: string;
  description: string | null;
  slug: string;
  img_url: string | null;
}

export default {
  async fetch(
    request: Request,
    env: Env,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.protocol === "http:") {
      url.protocol = "https:";

      return new Response(null, {
        status: 301,
        headers: {
          Location: url.toString(),
          "Cache-Control": "public, max-age=31536000",
        },
      });
    }

    // Reject repository metadata and environment files before
    // they can reach the SPA fallback in Cloudflare Assets.
    let decodedPath = url.pathname.toLowerCase();

    try {
      decodedPath = decodeURIComponent(url.pathname).toLowerCase();
    } catch {
      return withSecurityHeaders(
        new Response("Not Found", {
          status: 404,
          headers: {
            "Content-Type": "text/plain; charset=UTF-8",
            "Cache-Control": "no-store",
          },
        }),
      );
    }

    const sensitivePath =
      /(?:^|\/)\.(?:git|svn|hg)(?:\/|$)|(?:^|\/)\.env(?:\/|$|\.)/i;

    if (sensitivePath.test(decodedPath)) {
      return withSecurityHeaders(
        new Response("Not Found", {
          status: 404,
          headers: {
            "Content-Type": "text/plain; charset=UTF-8",
            "Cache-Control": "no-store",
          },
        }),
      );
    }

    if (url.pathname === "/api/blog/views" || url.pathname === "/api/blog/likes") {
      return withSecurityHeaders(await handleBlogInteraction(request, env, url.pathname));
    }

    if (url.pathname === "/robots.txt") {
      return withSecurityHeaders(
        new Response(
          `# Buscadores y asistentes que pueden consultar contenido público.
User-agent: OAI-SearchBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: Claude-User
Allow: /

User-agent: Googlebot
Allow: /

# Bots de entrenamiento: no autorizados a rastrear el sitio.
User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: Google-Extended
Disallow: /

# Regla general para el resto de rastreadores.
User-agent: *
Allow: /

Sitemap: https://elnidodelcaos.cl/sitemap.xml
`,
          {
            headers: {
              "Content-Type": "text/plain; charset=UTF-8",
              "Cache-Control": "no-store",
              "Content-Disposition": "inline",
            },
          },
        ),
      );
    }

    if (url.pathname === "/sitemap.xml") {
      try {
        const supabase = getSupabaseConfig(env);

        const response = await fetch(
          `${supabase.url}/rest/v1/Products?select=slug&slug=not.is.null&show_on_home=eq.true`,
          {
            headers: supabase.headers,
          },
        );

        if (!response.ok) {
          const errorBody = await response.text();

          console.error("Sitemap: Supabase request failed.", {
            status: response.status,
            statusText: response.statusText,
            body: errorBody.slice(0, 1000),
          });

          return withSecurityHeaders(
            new Response("Error al generar sitemap.", {
              status: 500,
              headers: {
                "Content-Type": "text/plain; charset=UTF-8",
              },
            }),
          );
        }

        const products =
          (await response.json()) as {
            slug: string | null;
          }[];

        const serviceSlugs = [
          ...new Set(
            products
              .map((product) => product.slug?.trim())
              .filter(
                (slug): slug is string =>
                  Boolean(slug),
              ),
          ),
        ];

        const blogResponse = await fetch(
          `${supabase.url}/rest/v1/BlogPosts?select=slug,published_at&status=eq.published&slug=not.is.null`,
          { headers: supabase.headers },
        );
        if (!blogResponse.ok) {
          console.error("Sitemap: blog query failed.", { status: blogResponse.status });
        }
        const blogPosts = blogResponse.ok
          ? (await blogResponse.json() as { slug: string | null; published_at: string | null }[])
          : [];
        const blogSlugs = [...new Set(blogPosts.map((post) => post.slug?.trim()).filter((slug): slug is string => Boolean(slug)))];

        const urls = [
          `
        <url>
          <loc>https://elnidodelcaos.cl/</loc>
        </url>
      `,
          `
        <url>
          <loc>https://elnidodelcaos.cl/grimorio</loc>
        </url>
      `,
          ...blogPosts
            .filter((post): post is { slug: string; published_at: string | null } => Boolean(post.slug?.trim()))
            .map((post) => `
        <url>
          <loc>https://elnidodelcaos.cl/grimorio/${escapeXml(encodeURIComponent(post.slug))}</loc>
          ${post.published_at && !Number.isNaN(Date.parse(post.published_at)) ? "<lastmod>" + new Date(post.published_at).toISOString() + "</lastmod>" : ""}
        </url>
      `),

          ...serviceSlugs.map((slug) => {
            const encodedSlug =
              encodeURIComponent(slug);

            return `
        <url>
          <loc>https://elnidodelcaos.cl/servicios/${escapeXml(
            encodedSlug,
          )}</loc>
        </url>
      `;
          }),
        ];

        const sitemap =
          `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`;

        return withSecurityHeaders(
          new Response(sitemap, {
            headers: {
              "Content-Type":
                "application/xml; charset=UTF-8",
              "Cache-Control": "no-store",
              "Content-Disposition": "inline",
            },
          }),
        );
      } catch (error) {
        console.error("Sitemap: unexpected error.", error);

        return withSecurityHeaders(
          new Response("Error al generar sitemap.", {
            status: 500,
            headers: {
              "Content-Type": "text/plain; charset=UTF-8",
            },
          }),
        );
      }
    }

    // Canonicalizar las rutas del Grimorio en una sola redirección.
    // También convierte las antiguas rutas /blog/... directamente a /grimorio/...
    const isLegacyBlogPath =
      url.pathname === "/blog/" || url.pathname.startsWith("/blog/");
    const isGrimorioPath =
      url.pathname === "/grimorio/" || url.pathname.startsWith("/grimorio/");

    if ((isLegacyBlogPath || isGrimorioPath) && url.pathname.endsWith("/")) {
      const cleanPath = url.pathname.replace(/\/+$/, "");
      const canonicalPath = isLegacyBlogPath
        ? "/grimorio" + cleanPath.slice("/blog".length)
        : cleanPath;

      return withSecurityHeaders(new Response(null, {
        status: 301,
        headers: {
          Location: url.origin + canonicalPath + url.search,
          "Cache-Control": "public, max-age=86400",
        },
      }));
    }

    if (url.pathname === "/blog" || url.pathname.startsWith("/blog/")) {
      const suffix = url.pathname.slice("/blog".length);
      return withSecurityHeaders(new Response(null, {
        status: 301,
        headers: {
          Location: "https://elnidodelcaos.cl/grimorio" + suffix + url.search,
          "Cache-Control": "public, max-age=86400",
        },
      }));
    }

    if (url.pathname === "/grimorio" || url.pathname.startsWith("/grimorio/")) {
      try {
        const supabase = getSupabaseConfig(env);
        const isBlogIndex = url.pathname === "/grimorio";
        const slug = isBlogIndex ? "" : decodeURIComponent(url.pathname.slice("/grimorio/".length));

        let title = "El Grimorio | Conocimiento y guía sobre Magia del Caos";
        let description = "Artículos de conocimiento y guía sobre Magia del Caos, tarot, rituales y los servicios de El Nido del Caos.";
        let canonical = "https://elnidodelcaos.cl/grimorio";
        let image = "https://elnidodelcaos.cl/seo_nido.png";
        let imageAlt = "El Grimorio de El Nido del Caos";
        let ogType = "website";
let structuredDataScript = "";
        let articleForHtml: { title: string; meta_description: string | null; content: unknown; cover_image_url: string | null; cover_image_alt: string | null } | null = null;

        if (!isBlogIndex) {
          const endpoint = new URL(supabase.url + "/rest/v1/BlogPosts");
endpoint.searchParams.set("select", "title,slug,meta_title,meta_description,cover_image_url,cover_image_alt,published_at,content");
          endpoint.searchParams.set("slug", "eq." + slug);
          endpoint.searchParams.set("status", "eq.published");
          endpoint.searchParams.set("limit", "1");

          const articleResponse = await fetch(endpoint.toString(), { headers: supabase.headers });
          if (!articleResponse.ok) {
            console.error("Blog SEO: Supabase request failed.", { status: articleResponse.status });
            throw new Error("No se pudieron consultar los metadatos del artículo.");
          }

          const articles = await articleResponse.json() as {
            title: string;
            slug: string;
            meta_title: string | null;
            meta_description: string | null;
            cover_image_url: string | null;
            cover_image_alt: string | null;
published_at: string | null;
            content: unknown;
          }[];
          const article = articles[0];

          if (!article) {
            return withSecurityHeaders(new Response("Not Found", {
              status: 404,
              headers: {
                "Content-Type": "text/plain; charset=UTF-8",
                "Cache-Control": "no-store",
                "X-Robots-Tag": "noindex, nofollow",
              },
            }));
          }

articleForHtml = article;
          title = (article.meta_title?.trim() || article.title)
          description = article.meta_description?.trim() || "Explora esta lectura de El Grimorio de El Nido del Caos.";
          canonical = "https://elnidodelcaos.cl/grimorio/" + encodeURIComponent(article.slug);
          image = normalizeSocialImage(article.cover_image_url || image);
          imageAlt = article.cover_image_alt || article.title;
          ogType = "article";
          const articleStructuredData = {
            "@context": "https://schema.org",
            "@type": "BlogPosting",
            "headline": article.title,
            "description": description,
            "image": [image],
            "mainEntityOfPage": { "@type": "WebPage", "@id": canonical },
            "url": canonical,
            "inLanguage": "es-CL",
            "publisher": { "@id": "https://elnidodelcaos.cl/#organization" },
            "isPartOf": { "@id": "https://elnidodelcaos.cl/#website" },
            ...(article.published_at ? { "datePublished": article.published_at } : {}),
          };
          const breadcrumbStructuredData = {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            "itemListElement": [
              { "@type": "ListItem", "position": 1, "name": "Inicio", "item": "https://elnidodelcaos.cl/" },
              { "@type": "ListItem", "position": 2, "name": "El Grimorio", "item": "https://elnidodelcaos.cl/grimorio" },
              { "@type": "ListItem", "position": 3, "name": article.title, "item": canonical },
            ],
          };
structuredDataScript = JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
              { ...articleStructuredData, "@context": undefined },
              { ...breadcrumbStructuredData, "@context": undefined },
            ],
          }).replace(/</g, "\\\\u003c");
            .map((schema) => JSON.stringify(schema).replace(/</g, "\\\\u003c"))
            .join("\\n");
        }

        const assetResponse = await env.ASSETS.fetch(new Request(new URL("/", request.url), request));
        const html = await assetResponse.text();
        const cleanedHtml = html
          .replace(/<title>[\s\S]*?<\/title>/i, "")
          .replace(/<meta\s+name=["']description["'][^>]*>/i, "")
          .replace(/<meta\s+name=["']robots["'][^>]*>/i, "")
          .replace(/<link\s+rel=["']canonical["'][^>]*>/i, "")
          .replace(/<meta\s+property=["']og:[^"']+["'][^>]*>/gi, "")
          .replace(/<meta\s+name=["']twitter:[^"']+["'][^>]*>/gi, "");

        const socialImage = normalizeSocialImage(image);
        const tags = [
          "<title>" + escapeHtml(title) + "</title>",
          '<meta name="description" content="' + escapeHtml(description) + '">',
          '<meta name="robots" content="index, follow">',
          '<link rel="canonical" href="' + escapeHtml(canonical) + '">',
          '<meta property="og:type" content="' + ogType + '">',
          '<meta property="og:title" content="' + escapeHtml(title) + '">',
          '<meta property="og:description" content="' + escapeHtml(description) + '">',
          '<meta property="og:url" content="' + escapeHtml(canonical) + '">',
          '<meta property="og:image" content="' + escapeHtml(socialImage) + '">',
          '<meta property="og:image:secure_url" content="' + escapeHtml(socialImage) + '">',
          '<meta property="og:image:type" content="' + (new URL(image).pathname.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg") + '">',
          '<meta property="og:image:alt" content="' + escapeHtml(imageAlt) + '">',
          '<meta property="og:site_name" content="El Nido del Caos">',
          '<meta property="og:locale" content="es_CL">',
          '<meta name="twitter:card" content="summary_large_image">',
          '<meta name="twitter:title" content="' + escapeHtml(title) + '">',
          '<meta name="twitter:description" content="' + escapeHtml(description) + '">',
          '<meta name="twitter:image" content="' + escapeHtml(socialImage) + '">',
          ...(structuredDataScript ? ['<script type="application/ld+json">' + structuredDataScript + '</script>'] : []),
        ].join("\n");

const modifiedHtmlWithHead = cleanedHtml.replace(/<\\/head>/i, tags + "\\n</head>");
        const articleHtml = articleForHtml ? renderBlogArticleHtml(articleForHtml) : "";
        const modifiedHtml = articleHtml
          ? modifiedHtmlWithHead.replace('<div id="root"></div>', '<div id="root">' + articleHtml + '</div>')
          : modifiedHtmlWithHead;
        const headers = new Headers(assetResponse.headers);
        headers.set("Content-Type", "text/html; charset=UTF-8");
        headers.set("Cache-Control", "no-cache, must-revalidate");

        return withSecurityHeaders(new Response(modifiedHtml, {
          status: assetResponse.status,
          headers,
        }));
      } catch (error) {
        console.error("Blog SEO: temporary lookup failure.", error);

        // Un fallo de Supabase no significa que el artículo no exista.
        // Entregamos la SPA con 503 para que los navegadores puedan cargarla
        // y los rastreadores reintenten la consulta más adelante.
        const assetResponse = await env.ASSETS.fetch(
          new Request(new URL("/", request.url), request),
        );
        const headers = new Headers(assetResponse.headers);
        headers.set("Content-Type", "text/html; charset=UTF-8");
        headers.set("Cache-Control", "no-store");
        headers.set("Retry-After", "300");

        return withSecurityHeaders(new Response(assetResponse.body, {
          status: 503,
          statusText: "Service Unavailable",
          headers,
        }));
      }
    }

    let serviceLookupFailed = false;

    if (url.pathname.startsWith("/servicios/")) {
      const slug = decodeURIComponent(
        url.pathname.slice("/servicios/".length),
      );

      if (slug) {
        try {
          const supabase = getSupabaseConfig(env);

          const productResponse = await fetch(
            `${supabase.url}/rest/v1/Products?select=name,description,slug,img_url&slug=eq.${encodeURIComponent(
              slug,
            )}&show_on_home=eq.true&limit=1`,
            {
              headers: supabase.headers,
            },
          );

          if (!productResponse.ok) {
            serviceLookupFailed = true;
            const errorBody = await productResponse.text();

            console.error("Service SEO: Supabase request failed.", {
              status: productResponse.status,
              statusText: productResponse.statusText,
              slug,
              body: errorBody.slice(0, 1000),
            });
          } else {
            const products =
              (await productResponse.json()) as ProductSEO[];

            const product = products[0];

            if (product) {
              const assetResponse =
                await env.ASSETS.fetch(
                  new Request(
                    new URL("/", request.url),
                    request,
                  ),
                );

              const html =
                await assetResponse.text();

              const title =
                `${product.name.replace(/\s+/g, " ").trim()} | El Nido del Caos`;

              const description =
                product.description?.trim() ||
                "Servicio disponible en Nido del Caos.";

              const canonical =
                `https://elnidodelcaos.cl/servicios/${encodeURIComponent(
                  product.slug,
                )}`;

              const image = product.img_url
                ? new URL(
                    product.img_url,
                    url.origin,
                  ).toString()
                : "https://elnidodelcaos.cl/seo_nido.png";

              const imageType = "image/webp";

              const cleanedHtml = html
                .replace(
                  /<title>[\s\S]*?<\/title>/i,
                  "",
                )
                .replace(
                  /<meta\s+name=["']description["'][^>]*>/i,
                  "",
                )
                .replace(
                  /<meta\s+name=["']robots["'][^>]*>/i,
                  "",
                )
                .replace(
                  /<link\s+rel=["']canonical["'][^>]*>/i,
                  "",
                )
                .replace(
                  /<meta\s+property=["']og:[^"']+["'][^>]*>/gi,
                  "",
                )
                .replace(
                  /<meta\s+name=["']twitter:[^"']+["'][^>]*>/gi,
                  "",
                );

              const serviceStructuredData = {
                "@context": "https://schema.org",
                "@type": "Service",
                "name": product.name,
                "description": description,
                "url": canonical,
                "image": image,
                "serviceType": product.name,
                "provider": { "@id": "https://elnidodelcaos.cl/#organization" },
                "areaServed": { "@type": "Country", "name": "Chile" },
              };
              const serviceJsonLd = JSON.stringify(serviceStructuredData).replace(/</g, "\\\\u003c");
              const imageDimensions = "";

              const seoTags = `\n<script type="application/ld+json">${serviceJsonLd}</script>
<title>${escapeHtml(title)}</title>

<meta
  name="description"
  content="${escapeHtml(description)}"
>

<meta
  name="robots"
  content="index, follow"
>

<link
  rel="canonical"
  href="${escapeHtml(canonical)}"
>

<meta
  property="og:type"
  content="website"
>

<meta
  property="og:title"
  content="${escapeHtml(title)}"
>

<meta
  property="og:description"
  content="${escapeHtml(description)}"
>

<meta
  property="og:url"
  content="${escapeHtml(canonical)}"
>

<meta
  property="og:image"
  content="${escapeHtml(image)}"
>

<meta
  property="og:image:type"
  content="${imageType}"
>
${imageDimensions}
<meta
  property="og:image:alt"
  content="${escapeHtml(product.name)}"
>

<meta
  property="og:site_name"
  content="Nido del Caos"
>

<meta
  property="og:locale"
  content="es_CL"
>

<meta
  name="twitter:card"
  content="summary_large_image"
>

<meta
  name="twitter:title"
  content="${escapeHtml(title)}"
>

<meta
  name="twitter:description"
  content="${escapeHtml(description)}"
>

<meta
  name="twitter:image"
  content="${escapeHtml(image)}"
>
`;

              const modifiedHtml =
                cleanedHtml.replace(
                  /<\/head>/i,
                  `${seoTags}\n</head>`,
                );

              const headers =
                new Headers(assetResponse.headers);

              headers.set(
                "Content-Type",
                "text/html; charset=UTF-8",
              );

              // HTML must be revalidated so clients do not keep references
              // to hashed JavaScript chunks from an older deployment.
              headers.set(
                "Cache-Control",
                "no-cache, must-revalidate",
              );

              return withSecurityHeaders(
                new Response(modifiedHtml, {
                  status: assetResponse.status,
                  headers,
                }),
              );
            }
          }
        } catch (error) {
          serviceLookupFailed = true;
          console.error("Service SEO: unexpected error.", {
            slug,
            error,
          });
        }
      }
    }

    const assetResponse =
      await env.ASSETS.fetch(request);

    // Revalidate HTML documents after deployments; keep asset caching unchanged.
    const responseHeaders = new Headers(assetResponse.headers);

    const isHtmlDocument =
      request.method === "GET" &&
      (request.headers.get("accept")?.includes("text/html") ||
        responseHeaders.get("content-type")?.includes("text/html"));

    // Unknown HTML routes must not be indexed as valid pages.
    // Keep the homepage and preserve service pages if Supabase is unavailable.
    if (
      isHtmlDocument &&
      url.pathname !== "/" &&
      !serviceLookupFailed
    ) {
      responseHeaders.set("Cache-Control", "no-store");
      responseHeaders.set("X-Robots-Tag", "noindex, nofollow");

      return withSecurityHeaders(
        new Response(assetResponse.body, {
          status: 404,
          statusText: "Not Found",
          headers: responseHeaders,
        }),
      );
    }

    if (isHtmlDocument) {
      responseHeaders.set(
        "Cache-Control",
        "no-cache, must-revalidate",
      );
    }

    return withSecurityHeaders(
      isHtmlDocument
        ? new Response(assetResponse.body, {
            status: assetResponse.status,
            statusText: assetResponse.statusText,
            headers: responseHeaders,
          })
        : assetResponse,
    );
  },
};

async function handleBlogInteraction(request: Request, env: Env, pathname: string): Promise<Response> {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { "Content-Type": "application/json; charset=UTF-8", "Cache-Control": "no-store" },
  });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) return json({ error: "Origin not allowed" }, 403);
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
    return json({ error: "Content-Type must be application/json" }, 415);
  }
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, "");
  if (!serviceRoleKey || !supabaseUrl) {
    console.error("Blog interaction API is missing server configuration.");
    return json({ error: "Service temporarily unavailable" }, 503);
  }
  let payload: Record<string, unknown>;
  try {
    const rawBody = await request.text();
    if (rawBody.length > 2048) return json({ error: "Request too large" }, 413);
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const postId = payload.postId;
  const visitorId = payload.visitorId;
  if (typeof postId !== "string" || !uuidPattern.test(postId) ||
      typeof visitorId !== "string" || !uuidPattern.test(visitorId)) {
    return json({ error: "Invalid article or visitor identifier" }, 400);
  }
  const action = pathname === "/api/blog/views" ? "view" : "like";
  if (action === "like" && typeof payload.toggle !== "boolean") return json({ error: "Invalid like action" }, 400);
  try {
    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
    const hmacKey = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(serviceRoleKey),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const digest = await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode("blog-rate-v1:" + clientIp));
    const rateKey = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, "0")).join("");
    const rpcName = action === "view" ? "blog_register_post_view_limited" : "blog_toggle_post_like_limited";
    const rpcBody = action === "view"
      ? { p_post_id: postId, p_visitor_id: visitorId, p_rate_key: rateKey }
      : { p_post_id: postId, p_visitor_id: visitorId, p_toggle: payload.toggle, p_rate_key: rateKey };
    const rpcResponse = await fetch(supabaseUrl + "/rest/v1/rpc/" + rpcName, {
      method: "POST",
      headers: { apikey: serviceRoleKey, Authorization: "Bearer " + serviceRoleKey, "Content-Type": "application/json" },
      body: JSON.stringify(rpcBody),
    });
    const responseText = await rpcResponse.text();
    if (!rpcResponse.ok) {
      if (responseText.includes("Rate limit exceeded")) return json({ error: "Too many requests. Try again shortly." }, 429);
      console.error("Blog interaction RPC failed.", { action, status: rpcResponse.status });
      return json({ error: "Unable to save this interaction" }, 502);
    }
    const result = responseText ? JSON.parse(responseText) as unknown : null;
    if (action === "view") {
      const views = Number(result);
      if (!Number.isFinite(views) || views < 0) return json({ error: "Invalid response from service" }, 502);
      return json({ views });
    }
    const state = (Array.isArray(result) ? result[0] : result) as { like_count?: number; liked?: boolean } | null;
    if (!state || !Number.isFinite(Number(state.like_count)) || typeof state.liked !== "boolean") {
      return json({ error: "Invalid response from service" }, 502);
    }
    return json({ like_count: Number(state.like_count), liked: state.liked });
  } catch (error) {
    console.error("Blog interaction request failed.", error);
    return json({ error: "Service temporarily unavailable" }, 503);
  }
}

function renderBlogArticleHtml(article: {
  title: string;
  meta_description: string | null;
  content: unknown;
  cover_image_url: string | null;
  cover_image_alt: string | null;
}): string {
  const body = article.content && typeof article.content === "object"
    ? article.content as { content?: unknown[] }
    : {};
  const blocks = Array.isArray(body.content) ? body.content : [];
  const rendered = blocks.map(renderBlogNode).join("");
  const description = article.meta_description?.trim() || "";
  const image = article.cover_image_url && /^https:\/\//i.test(article.cover_image_url)
    ? '<img src="' + escapeHtml(article.cover_image_url) + '" alt="' + escapeHtml(article.cover_image_alt || article.title) + '" loading="lazy">'
    : "";
  return '<main class="seo-readable-content"><article><header><h1>' +
    escapeHtml(article.title) + '</h1>' +
    (description ? '<p>' + escapeHtml(description) + '</p>' : '') +
    image + '</header><div>' + rendered + '</div></article></main>';
}

function renderBlogNode(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const node = value as { type?: unknown; text?: unknown; content?: unknown; attrs?: Record<string, unknown> };
  const type = typeof node.type === "string" ? node.type : "";
  const children = Array.isArray(node.content) ? node.content.map(renderBlogNode).join("") : "";
  const text = typeof node.text === "string" ? escapeHtml(node.text) : "";
  if (type === "text") return text;
  if (type === "paragraph") return '<p>' + children + '</p>';
  if (type === "heading") {
    const tag = Number(node.attrs?.level) === 3 ? "h3" : "h2";
    return '<' + tag + '>' + children + '</' + tag + '>';
  }
  if (type === "bulletList") return '<ul>' + children + '</ul>';
  if (type === "orderedList") return '<ol>' + children + '</ol>';
  if (type === "listItem") return '<li>' + children + '</li>';
  if (type === "blockquote") return '<blockquote>' + children + '</blockquote>';
  if (type === "horizontalRule") return '<hr>';
  if (type === "table") return '<table><tbody>' + children + '</tbody></table>';
  if (type === "tableRow") return '<tr>' + children + '</tr>';
  if (type === "tableHeader") return '<th>' + children + '</th>';
  if (type === "tableCell") return '<td>' + children + '</td>';
  return children || text;
}

function normalizeSocialImage(value: string): string {
  try {
    const imageUrl = new URL(value);
    // WhatsApp link previews are more reliable with JPEG/PNG than WebP.
    // Preserve Cloudinary asset identity while requesting JPEG delivery.
    if (imageUrl.hostname === "res.cloudinary.com") {
      imageUrl.pathname = imageUrl.pathname.replace(/\/upload\/(?:[^/]+\/)*v\d+\//, "/upload/f_jpg,q_auto/v" + (imageUrl.pathname.match(/\/v(\d+)\//)?.[1] ?? "") + "/");
      imageUrl.pathname = imageUrl.pathname.replace(/\/upload\/(?:f_webp|f_auto)(?:,[^/]*)?\//, "/upload/f_jpg,q_auto/");
      imageUrl.pathname = imageUrl.pathname.replace(/\/upload\/f_jpg,q_auto\/f_jpg,q_auto\//, "/upload/f_jpg,q_auto/");
    }
    return imageUrl.toString();
  } catch {
    return value;
  }
}

function getSupabaseConfig(env: Env): {
  url: string;
  headers: HeadersInit;
} {
  const url = env.SUPABASE_URL?.trim().replace(/\/$/, "");
  const key = env.SUPABASE_KEY?.trim();

  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL y SUPABASE_KEY deben estar configuradas en el Worker.",
    );
  }

  return {
    url,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
  };
}

function withSecurityHeaders(
  response: Response,
): Response {
  const headers = new Headers(
    response.headers,
  );

  headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains",
  );

  headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "connect-src 'self' https://*.supabase.co",
      "img-src 'self' data: blob: https://*.supabase.co https://res.cloudinary.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  );

  headers.set(
    "X-Content-Type-Options",
    "nosniff",
  );

  headers.set(
    "X-Frame-Options",
    "DENY",
  );

  headers.set(
    "Referrer-Policy",
    "strict-origin-when-cross-origin",
  );

  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );

  return new Response(
    response.body,
    {
      status: response.status,
      statusText: response.statusText,
      headers,
    },
  );
}

function escapeHtml(
  value: string,
): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeXml(
  value: string,
): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
