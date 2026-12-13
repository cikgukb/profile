import { buildPages } from './blog-pages.mjs?v=20261214';

// One non-forced Git update keeps the editor, public cards, articles and sitemap in sync.
export async function publishBlog(token, originalPosts, posts, source) {
    async function github(endpoint, data, method = data ? 'POST' : 'GET') {
        const response = await fetch('https://api.github.com/repos/cikgukb/profile/' + endpoint, {
            method,
            cache: 'no-store',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: data && JSON.stringify(data)
        });
        if (!response.ok) throw Error('GitHub ' + response.status + '. Semak akses dan muat semula sebelum mencuba lagi.');
        return response.json();
    }
    const head = await github('commits/main');
    async function read(path) {
        const { content } = await github('contents/' + path + '?ref=' + head.sha);
        return new TextDecoder().decode(Uint8Array.from(atob(content), c => c.charCodeAt(0))).replaceAll('\r\n', '\n');
    }
    const [previous, home, blog] = await Promise.all(['js/blog-data.js', 'index.html', 'blog.html'].map(read));
    const match = previous.match(/const BLOG_DATA\s*=\s*(\[[\s\S]*\]);\s*$/);
    if (!match || JSON.stringify(JSON.parse(match[1])) !== JSON.stringify(originalPosts)) {
        throw Error('Blog sudah berubah di GitHub. Muat turun salinan draf dan muat semula halaman.');
    }
    const files = buildPages(posts, home, blog);
    const before = buildPages(originalPosts, home, blog);
    files['js/blog-data.js'] = source;
    const tree = Object.entries(files).filter(([path, content]) => before[path] !== content)
        .map(([path, content]) => ({ path, type: 'blob', mode: '100644', content }));
    for (const path of Object.keys(before)) {
        if (path.startsWith('artikel/') && !files[path]) tree.push({ path, type: 'blob', mode: '100644', sha: null });
    }
    const next = await github('git/trees', { base_tree: head.commit.tree.sha, tree });
    const commit = await github('git/commits', {
        message: 'Publish blog posts and refresh article pages and sitemap',
        tree: next.sha, parents: [head.sha]
    });
    await github('git/refs/heads/main', { sha: commit.sha, force: false }, 'PATCH');
}
