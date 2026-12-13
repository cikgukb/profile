import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPages } from '../js/blog-pages.mjs';
import { publishBlog } from '../js/publish-blog.mjs';

const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const home = read('index.html');
const blog = read('blog.html');
const source = read('js/blog-data.js');
const posts = JSON.parse(source.match(/const BLOG_DATA\s*=\s*(\[[\s\S]*\]);\s*$/)[1]);
const pages = buildPages(posts, home, blog);

test('round-trip, unique articles and old links', () => {
    assert.equal(pages['index.html'], home);
    assert.equal(pages['blog.html'], blog);
    assert.equal(pages['sitemap.xml'], read('sitemap.xml'));
    for (const post of posts) {
        const path = 'artikel/' + post.slug + '.html';
        assert.equal(pages[path], read(path));
        assert.ok(pages[path].includes(encodeURIComponent('https://cikgukb.my/' + path)));
        assert.ok(blog.includes('href="/' + path + '"'));
    }
});
test('invalid and repeated slugs cannot overwrite other files', () => {
    for (const slug of ['../admin', '', 'x?q', posts[0].slug]) {
        assert.throws(() => buildPages([...posts, { ...posts[0], slug }], home, blog), /Slug/);
    }
});
test('publishing a draft updates the site in one commit and refuses stale data', async t => {
    const writes = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        const path = url.split('/profile/')[1];
        if (path === 'commits/main') return Response.json({ sha: 'head', commit: { tree: {sha: 'base'} } });
        if (path.startsWith('contents/')) {
            const filename = path.split('?')[0].slice('contents/'.length);
            return Response.json({content: Buffer.from(read(filename)).toString('base64')});
        }
        writes.push([path, JSON.parse(options.body)]);
        return Response.json({sha: 'new'});
    });
    const next = [{...posts[0], slug: 'contoh-artikel-baru'}, ...posts.slice(1)];
    const updated = 'const BLOG_DATA = ' + JSON.stringify(next) + ';';
    await assert.rejects(publishBlog('mock', next, posts, updated), /sudah berubah/);
    assert.equal(writes.length, 0);
    await publishBlog('mock', posts, next, updated);
    assert.deepEqual(writes.map(x => x[0]), ['git/trees', 'git/commits', 'git/refs/heads/main']);
    const tree = writes[0][1].tree;
    for (const name of ['index.html', 'blog.html', 'sitemap.xml', 'js/blog-data.js', 'artikel/contoh-artikel-baru.html']) {
        assert.ok(tree.find(entry => entry.path === name).content.includes('contoh-artikel-baru'));
    }
    assert.equal(tree.find(entry => entry.path === 'artikel/' + posts[0].slug + '.html').sha, null);
    assert.equal(writes[2][1].force, false);
});
