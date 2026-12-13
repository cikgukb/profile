// Render a readable list before the interactive filters and case studies load.
import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync('js/projects-data.js', 'utf8');
const { featured, archive } = runInNewContext(source + '\n({ featured: FEATURED_PROJECTS, archive: ARCHIVE_PROJECTS })');
const esc = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function render(html, key, list) {
    const marker = new RegExp(`<!-- ${key}:start -->[\\s\\S]*?<!-- ${key}:end -->`);
    if (!marker.test(html)) throw Error('Semak templat ' + key);
    const prefix = key === 'featured' ? 'feat' : 'arch';
    const cards = list.map(project => {
        const name = esc(project.name);
        const heading = project.demo ? `<a class="text-link" href="${esc(project.demo)}">${name}</a>` : name;
        const desc = esc((project.tagline || project.desc).ms);
        return `<article class="${prefix}-card"><div class="${prefix}-body"><h3>${heading}</h3><p>${desc}</p></div></article>`;
    });
    return html.replace(marker, () => `<!-- ${key}:start -->\n${cards.join('\n')}\n<!-- ${key}:end -->`);
}

for (const file of ['index.html', 'projek.html']) {
    const original = readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
    let html = render(original, 'featured', featured);
    if (file === 'projek.html') html = render(html, 'archive', archive);
    if (process.argv.includes('--check')) {
        if (html !== original) throw Error('Jana semula ' + file);
    } else writeFileSync(file, html);
}
console.log(featured.length + ' projek pilihan dan ' + archive.length + ' projek arkib.');
