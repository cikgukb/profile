import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { buildPages } from '../js/blog-pages.mjs';

const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const source = read('js/blog-data.js').match(/const BLOG_DATA\s*=\s*(\[[\s\S]*\]);\s*$/);
if (!source) throw Error('Semak format js/blog-data.js');
const posts = JSON.parse(source[1]);
const files = buildPages(posts, read('index.html'), read('blog.html'));
mkdirSync('artikel', { recursive: true });
for (const [path, html] of Object.entries(files)) {
    if (process.argv.includes('--check')) {
        if (read(path) !== html) throw Error('Jana semula ' + path);
    } else writeFileSync(path, html);
}
for (const path of readdirSync('artikel')) {
    if (path.endsWith('.html') && !files['artikel/' + path]) throw Error('Semak artikel lama ' + path);
}
console.log(posts.length + ' artikel, dua senarai dan sitemap.xml disemak.');
