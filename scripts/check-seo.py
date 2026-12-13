"""Check raw HTML and sitemap without JavaScript. Run from the repository root."""
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote
from urllib.request import Request, urlopen
import json
import sys
import xml.etree.ElementTree as ET

SITE = 'https://cikgukb.my/'
LIVE = '--live' in sys.argv


def load(url):
    if LIVE:
        request = Request(url, headers={"User-Agent": "CikguKB-Site-Check/1.0 (+https://cikgukb.my/)"})
        with urlopen(request, timeout=25) as response:
            assert response.status == 200 and response.url == url, url
            assert 'noindex' not in response.headers.get('X-Robots-Tag', ''), url
            return response.read().decode()
    return Path(unquote(urlsplit(url).path).strip('/') or 'index.html').read_text(encoding='utf8')


class Page(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.tags, self.schemas, self.titles = [], [], []
        self.capture = None
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.tags.append((tag, attrs))
        if tag == 'title' or (tag == 'script' and attrs.get('type') == 'application/ld+json'):
            self.capture = []

    def handle_data(self, data):
        if self.capture is not None:
            self.capture.append(data)

    def handle_endtag(self, tag):
        if self.capture is None:
            return
        if tag == 'title':
            self.titles.append(''.join(self.capture))
        elif tag == 'script':
            data = json.loads(''.join(self.capture))
            self.schemas.extend(data.get('@graph', [data]))
        else:
            return
        self.capture = None

    def select(self, tag, **attributes):
        return [attrs for el, attrs in self.tags if tag == el and
                all(attrs.get(k) == v for k, v in attributes.items())]


def check():
    urls = [n.text for n in ET.fromstring(load(SITE + 'sitemap.xml')).findall('{*}url/{*}loc')]
    assert len(set(urls)) == len(urls) and all(u.startswith(SITE) for u in urls)
    assert SITE in urls and SITE + 'admin.html' not in urls
    assert 'Sitemap: ' + SITE + 'sitemap.xml' in load(SITE + 'robots.txt')
    with ThreadPoolExecutor(max_workers=5) as pool:
        pages = dict(zip(urls, pool.map(lambda u: Page(load(u)), urls)))
    targets = set()
    descriptions, titles = set(), set()
    for url, page in pages.items():
        assert len(page.select('h1')) == 1 and len(page.titles) == 1, url
        titles.update(page.titles)
        descriptions.add(page.select('meta', name='description')[0]['content'])
        assert [a['href'] for a in page.select('link', rel='canonical')] == [url], url
        assert page.select('meta', property='og:url')[0]['content'] == url, url
        assert not any('noindex' in m['content'] for m in page.select('meta', name='robots')), url
        if '/artikel/' in url:
            schema = next(x for x in page.schemas if x['@type'] == 'BlogPosting')
            assert schema['mainEntityOfPage'] == url and schema['headline'] in page.titles[0], url
            assert page.select('time', datetime=schema['datePublished']), url
            assert page.select('div', **{'class': 'blog-article-body'}) and page.select('p'), url
            assert any(x['@type'] == 'BreadcrumbList' for x in page.schemas)
            assert any(urljoin(SITE, a.get('href','')) == url for a in pages[SITE+'blog.html'].select('a')), url
        for tag, attrs in page.tags:
            href = attrs.get('href') or attrs.get('src')
            if tag == 'meta' and attrs.get('property') == 'og:image':
                href = attrs.get('content')
            if not href:
                continue
            dest = urljoin(url, href)
            if not dest.startswith(SITE):
                continue
            path = unquote(urlsplit(dest).path).strip('/') or 'index.html'
            assert not path.startswith('cdn-cgi/l/email-protection'), url
            assert Path(path).is_file(), (url, path)
            if tag == 'a' and not href.startswith('#'):
                targets.add(dest.split('#')[0])
    assert len(titles) == len(descriptions) == len(urls)
    assert not set(urls) - targets, set(urls) - targets
    print('LIVE' if LIVE else 'LOCAL', len(urls), 'unique pages verified,', sum('/artikel/' in u for u in urls), 'articles')


if __name__ == '__main__':
    check()
