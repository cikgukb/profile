// HTTP routes only. HTTPS and other subdomains continue to use their own origins.
export default {
    fetch(request) {
        const url = new URL(request.url);
        if (url.protocol !== 'http:' || !['cikgukb.my', 'www.cikgukb.my'].includes(url.hostname)) {
            return fetch(request);
        }
        url.protocol = 'https:';
        url.host = 'cikgukb.my';
        url.port = '';
        if (url.pathname === '/index.html') url.pathname = '/';
        return Response.redirect(url.href, 301);
    }
};
