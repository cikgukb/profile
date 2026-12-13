// Shared by the admin publisher and scripts/build-blog.mjs. Input HTML comes from the site editor.
const site = 'https://cikgukb.my';
const categories = { ai: 'AI & Prompt', marketing: 'Pemasaran', automation: 'Automasi', strategy: 'Strategi' };
const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');
const text = (field, lang = 'ms') => typeof field === 'string' ? field : field?.[lang] || field?.ms || '';
const path = post => `/artikel/${post.slug}.html`;
const bilingual = field => `data-en="${escape(text(field, 'en'))}">${escape(text(field))}`;
const link = post => `<a href="${path(post)}" ${bilingual(post.title)}</a>`;
const date = iso => {
    const display = lang => new Date(iso + 'T00:00:00Z').toLocaleDateString(lang, {
        day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
    });
    return `<time datetime="${iso}" data-en="${display('en-GB')}">${display('ms-MY')}</time>`;
};
const category = p => `<span class="blog-cat-tag" data-i18n="blog.filter.${p.category}">${escape(categories[p.category])}</span>`;
const body = content => content.trim().replace(/[ \t]+$/gm, '')
    .replace(/(src|href|poster)="(?:\.\/)?assets\//g, '$1="/assets/')
    .replace(/(<\/?)h3(?=[ >])/gi, '$1h2');

function card(post, heading) {
    const image = post.coverImage
        ? `<img src="${escape(post.coverImage)}" width="600" height="300" loading="lazy" alt="">`
        : `<div class="blog-cover-placeholder" aria-hidden="true"><span class="cover-mark">${escape(text(post.title)[0])}</span>${category(post)}</div>`;
    return `<article class="blog-card" data-category="${post.category}" data-tags="${escape((post.tags || []).join(' '))}">
    <div class="blog-cover">${image}</div>
    <div class="blog-body">
        <div class="blog-meta-top">${category(post)}<span class="blog-read-time" ${bilingual(post.readTime)}</span></div>
        <${heading} class="blog-title">${link(post)}</${heading}>
        <p class="blog-excerpt" ${bilingual(post.excerpt)}</p>
        <div class="blog-footer"><span class="blog-date">${date(post.date)}</span>
            <a class="blog-read-btn" href="${path(post)}"><span data-i18n="blog.readMore">Baca Artikel</span> <span aria-hidden="true">↗</span></a>
        </div>
    </div>
</article>`;
}

function section(html, start, end) {
    const a = html.indexOf(start);
    const b = html.indexOf(end, a + start.length);
    if (a < 0 || b < 0) throw Error('Templat tidak lengkap. Semak ' + start);
    return html.slice(a, b);
}

function articlePage(post, posts, blog) {
    const url = site + path(post);
    const title = text(post.title);
    const desc = text(post.excerpt);
    const author = post.author || 'Kamarul Bahareen (Cikgu KB)';
    const isOwner = author === 'Kamarul Bahareen (Cikgu KB)';
    const image = new URL(post.coverImage || '/assets/og/og-cover.jpg', site).href;
    const schema = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'BlogPosting', '@id': url + '#post', url, mainEntityOfPage: url,
                headline: title, description: desc, inLanguage: 'ms-MY',
                datePublished: post.date, articleSection: categories[post.category],
                ...(post.coverImage ? { image } : {}),
                author: { '@type': 'Person', name: author, ...(isOwner ? { '@id': site + '/#person', url: site + '/profil.html' } : {}) },
                publisher: { '@type': 'Organization', name: 'KB Beyond Creative Sdn Bhd', url: site + '/' }
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [['Utama', '/'], ['Blog', '/blog.html'], [title, path(post)]].map(([name, href], i) =>
                    ({ '@type': 'ListItem', position: i + 1, name, item: site + href }))
            }
        ]
    };
    const score = b => (post.category === b.category ? 2 : 0) +
        (b.tags || []).filter(tag => post.tags?.includes(tag)).length;
    const related = posts.filter(b => b !== post).sort((a, b) => score(b) - score(a)).slice(0, 3);
    const assets = section(blog, '<!-- Icons -->', '</head>');
    const nav = section(blog, '<nav class="navbar"', '</nav>') + '</nav>';
    const footer = section(blog, '<footer class="footer">', '</footer>') + '</footer>';
    const scripts = section(blog, '<script src="js/i18n.js', '</body>');
    const absolute = html => html.replace(/(href|src)="(?!\/|#|[a-z]+:)/g, '$1="/');
    const enBody = body(text(post.content, 'en'));
    const msBody = body(text(post.content));
    const share = 'https://wa.me/?text=' + encodeURIComponent(title + '\n' + url);
    return `<!DOCTYPE html>
<html lang="ms">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escape(title)} | Cikgu KB</title>
    <meta name="description" content="${escape(desc)}">
    <meta name="author" content="${escape(author)}">
    <meta name="robots" content="max-image-preview:large">
    <link rel="canonical" href="${url}">
    <meta property="og:type" content="article">
    <meta property="og:locale" content="ms_MY">
    <meta property="og:site_name" content="Cikgu KB">
    <meta property="og:title" content="${escape(title)}">
    <meta property="og:description" content="${escape(desc)}">
    <meta property="og:image" content="${escape(image)}">
    <meta property="og:url" content="${url}">
    <meta property="article:published_time" content="${post.date}">
    <meta name="twitter:card" content="summary_large_image">
    <script type="application/ld+json">${json(schema)}</script>
    ${absolute(assets)}</head>
<body data-page="article">
    <a class="skip-link" href="#bacaan">Terus ke artikel</a>
    ${absolute(nav).replace('aria-current="page"', 'aria-current="true"')}
    <main id="bacaan">
        <article>
            <header class="hero page-hero dark reading-head">
                <div class="blueprint-grid" aria-hidden="true"></div>
                <div class="container">
                    <nav class="crumb mono" aria-label="Jejak halaman"><a href="/" data-i18n="nav.home">Utama</a> / <a href="/blog.html">Blog</a> / ${category(post)}</nav>
                    <h1 class="hero-title" ${bilingual(post.title)}</h1>
                    <div class="blog-article-meta">
                        <span>${isOwner ? `<a href="/profil.html" rel="author">${escape(author)}</a>` : escape(author)}</span>
                        ${date(post.date)}
                        <span ${bilingual(post.readTime)}</span>
                    </div>
                </div>
            </header>
            <div class="container blog-article-content">
                <div class="blog-article-body" lang="ms">${msBody}</div>
${msBody === enBody ? '' : `                <template id="englishBody">${enBody}</template>`}
                <div class="blog-article-footer">
                    <a class="text-link" href="/blog.html" data-i18n="article.back">Semua artikel</a>
                    <a class="btn btn-wa btn-sm" href="${share}" target="_blank" rel="noopener" data-i18n="blog.share">Kongsi Artikel</a>
                </div>
            </div>
        </article>
        <aside class="container blog-article-content related">
            ${related.length ? `<h2 data-i18n="blog.related">Bacaan seterusnya</h2>
            <ul>${related.map(b => `<li>${link(b)}</li>`).join('\n')}</ul>` : ''}
            <a class="text-link" href="/latihan.html" data-i18n="blog.training">Terokai latihan AI dan pemasaran digital</a>
        </aside>
    </main>
    ${absolute(footer)}
    ${absolute(scripts)}</body>
</html>
`;
}

export function buildPages(posts, home, blog) {
    const slugs = new Set();
    for (const post of posts) {
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug || '') || slugs.has(post.slug))
            throw Error('Slug tidak sah atau berulang. Semak ' + post.slug);
        if (!Object.hasOwn(categories, post.category) || !/^\d{4}-\d\d-\d\d$/.test(post.date) ||
            !text(post.title) || !text(post.excerpt) || !text(post.content))
            throw Error('Maklumat artikel tidak lengkap. Semak ' + post.slug);
        slugs.add(post.slug);
    }
    const update = (html, list, tag) => {
        const start = '<!-- posts:start -->', end = '<!-- posts:end -->';
        const oldGrid = section(html, start, end);
        return html.replace(oldGrid, () => start + '\n' + list.map(p => card(p, tag)).join('\n') + '\n');
    };
    const files = {
        'index.html': update(home, posts.slice(0, 3), 'h3'),
        'blog.html': update(blog, posts, 'h2')
    };
    for (const p of posts) files[path(p).slice(1)] = articlePage(p, posts, blog);
    const urls = ['/', '/profil.html', '/latihan.html', '/projek.html', '/coaching.html', '/blog.html', ...posts.map(path)];
    files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => `  <url><loc>${site}${url}</loc></url>`).join('\n')}
</urlset>
`;
    return files;
}
