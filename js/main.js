/* ============================================================
   INTERAKSI — cikgukb.my
   Dikongsi oleh index.html, projek.html, profil.html, blog.html.
   Bergantung pada: js/i18n.js (I18N). Data lain adalah pilihan —
   setiap fungsi render menyemak dahulu sama ada elemen & datanya wujud:
     js/projects-data.js      FEATURED_PROJECTS, ARCHIVE_PROJECTS, ARCHIVE_CATEGORIES
     js/testimonials-data.js  TESTIMONIALS
   ============================================================ */

(function () {
    'use strict';

    /* ---------- keadaan ---------- */
    let lang = getSavedLang();
    let activeCat = getInitialCat();
    let searchTerm = '';
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const PAGE = document.body.dataset.page || 'home';

    const HAS = {
        projects: typeof FEATURED_PROJECTS !== 'undefined' && typeof ARCHIVE_PROJECTS !== 'undefined',
        blog: !!document.getElementById('blogGrid'),
        testimonials: typeof TESTIMONIALS !== 'undefined' && Array.isArray(TESTIMONIALS) && TESTIMONIALS.length > 0
    };

    function getSavedLang() {
        try {
            const saved = localStorage.getItem('siteLang');
            return saved === 'en' ? 'en' : 'ms';
        } catch (e) { return 'ms'; }
    }

    function getInitialCat() {
        try {
            const cat = new URLSearchParams(window.location.search).get('cat') || location.hash.match(/^#arkib-([a-z-]+)$/)?.[1];
            if (cat && typeof ARCHIVE_CATEGORIES !== 'undefined' && ARCHIVE_CATEGORIES.some(c => c.id === cat)) return cat;
        } catch (e) { /* URL tidak disokong */ }
        return 'all';
    }

    function t(key) {
        return (I18N[lang] && I18N[lang][key]) || I18N.ms[key] || key;
    }

    function loc(field) {
        if (field == null) return '';
        return typeof field === 'object' && !Array.isArray(field) ? (field[lang] || field.ms || '') : field;
    }

    const esc = s => String(s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));

    /* ---------- bahasa ---------- */
    function applyLanguage(next) {
        lang = next === 'en' ? 'en' : 'ms';
        try { localStorage.setItem('siteLang', lang); } catch (e) { /* file:// */ }
        document.documentElement.lang = lang;

        const archiveTotal = HAS.projects ? String(ARCHIVE_PROJECTS.length) : '';
        document.querySelectorAll('[data-i18n]').forEach(el => {
            el.innerHTML = t(el.dataset.i18n).replace('{n}', archiveTotal);
        });
        document.querySelectorAll('[data-i18n-ph]').forEach(el => {
            el.setAttribute('placeholder', t(el.dataset.i18nPh));
        });
        document.querySelectorAll('[data-i18n-label]').forEach(el => {
            el.setAttribute('aria-label', t(el.dataset.i18nLabel));
        });

        // setiap halaman ada meta & tajuk sendiri (kunci: meta.description.<page>, meta.title.<page>)
        const metaKey = 'meta.description.' + PAGE;
        const meta = document.querySelector('meta[name="description"]');
        if (meta && PAGE !== 'article') meta.setAttribute('content', I18N.ms[metaKey] ? t(metaKey) : t('meta.description'));
        const titleKey = 'meta.title.' + PAGE;
        if (I18N.ms[titleKey]) document.title = t(titleKey);

        document.querySelectorAll('.lang-btn').forEach(btn => {
            const on = btn.dataset.lang === lang;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-pressed', String(on));
        });

        renderFeatured();
        renderFilters();
        renderArchive();
        renderArchiveTeaser();
        renderEventsFilter();
        renderEvents();
        injectEventJsonLd();
        translateContent();
        renderBlogFilter();
        renderBlog();
        renderTestimonials();
    }

    /* ---------- ikon SVG ---------- */
    const ICON_EXT = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    /* ---------- modal (kajian kes, butiran acara) ---------- */
    const modal = document.getElementById('caseModal');
    const caseBody = document.getElementById('caseBody');
    let lastFocus = null;

    function openModal(html) {
        if (!modal || !caseBody) return;
        caseBody.innerHTML = html;
        lastFocus = document.activeElement;
        modal.hidden = false;
        document.body.classList.add('modal-open');
        const panel = modal.querySelector('.case-panel');
        if (panel) panel.scrollTop = 0;
        modal.querySelector('.case-close').focus();
        caseBody.querySelectorAll('[data-close-goto]').forEach(a => {
            a.addEventListener('click', () => closeModal());
        });
        updateDock();
    }

    function closeModal() {
        if (!modal || modal.hidden) return;
        modal.hidden = true;
        document.body.classList.remove('modal-open');
        if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
        updateDock();
    }

    if (modal) {
        modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeModal));
        document.addEventListener('keydown', e => {
            if (modal.hidden) return;
            if (e.key === 'Escape') closeModal();
            if (e.key === 'Tab') {
                const focusables = modal.querySelectorAll('button, a[href], input, select, textarea');
                const first = focusables[0], last = focusables[focusables.length - 1];
                if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
                else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
            }
        });
    }

    function caseSection(title, html) {
        return '<div class="case-section"><h4>' + esc(title) + '</h4>' + html + '</div>';
    }

    /* ---------- projek pilihan ---------- */
    function statusLabel(status) {
        return t('proj.status.' + status);
    }

    function renderFeatured() {
        const grid = document.getElementById('featuredGrid');
        if (!grid || !HAS.projects) return;

        grid.innerHTML = FEATURED_PROJECTS.map((p, i) => {
            const visual = p.image
                ? '<img src="' + esc(p.image) + '" width="880" height="550" loading="lazy" alt="' + esc(loc(p.imageAlt)) + '">'
                : '<div class="feat-cover" role="img" aria-label="' + esc(loc(p.imageAlt)) + '">' +
                  '<span class="cover-name">' + esc(p.name.split('—')[0].trim()) + '</span>' +
                  '<span class="cover-sub">' + esc(loc(p.category)) + '</span></div>';

            const demo = p.demo
                ? '<a href="' + esc(p.demo) + '" target="_blank" rel="noopener">' + t('proj.demo') + ' ' + ICON_EXT + '</a>'
                : '';

            const preview = PAGE === 'home'
                ? '<button type="button" class="preview-open" data-case="' + i + '" tabindex="-1" aria-label="' +
                  esc(t('proj.case') + ' — ' + p.name) + '"><span>' + esc(t('proj.case')) + ' ↗</span></button>'
                : '';

            return '<article class="feat-card">' +
                '<div class="feat-visual">' + visual +
                '<span class="feat-status is-' + esc(p.status) + '">' + esc(statusLabel(p.status)) + '</span>' + preview + '</div>' +
                '<div class="feat-body">' +
                '<span class="feat-cat mono">' + esc(loc(p.category)) + '</span>' +
                '<h3>' + esc(p.name) + '</h3>' +
                '<p>' + esc(loc(p.tagline)) + '</p>' +
                '<div class="tech-row">' + p.tech.map(x => '<span class="tech-tag">' + esc(x) + '</span>').join('') + '</div>' +
                '<div class="feat-links">' +
                '<button type="button" class="case-btn" data-case="' + i + '">' + t('proj.case') + '</button>' +
                demo +
                '</div></div></article>';
        }).join('');

        grid.querySelectorAll('[data-case]').forEach(btn => {
            btn.addEventListener('click', () => openCase(Number(btn.dataset.case)));
        });
        grid.dispatchEvent(new Event('projectsrendered'));
    }

    function openCase(index) {
        const p = FEATURED_PROJECTS[index];
        if (!p) return;
        const cs = p.caseStudy;

        const demo = p.demo
            ? '<a class="btn btn-solid" href="' + esc(p.demo) + '" target="_blank" rel="noopener">' + t('proj.demo') + ' ' + ICON_EXT + '</a>'
            : '';
        const contactHref = document.getElementById('hubungi') ? '#hubungi' : '/#hubungi';

        openModal(
            '<span class="case-kicker mono">' + esc(loc(p.category)) + ' · ' + esc(statusLabel(p.status)) + '</span>' +
            '<h3 id="caseTitle">' + esc(p.name) + '</h3>' +
            '<p class="case-tagline">' + esc(loc(p.tagline)) + '</p>' +
            caseSection(t('case.problem'), '<p>' + esc(loc(cs.problem)) + '</p>') +
            caseSection(t('case.audience'), '<p>' + esc(loc(cs.audience)) + '</p>') +
            caseSection(t('case.solution'), '<p>' + esc(loc(cs.solution)) + '</p>') +
            caseSection(t('case.features'), '<ul>' + (cs.features[lang] || cs.features.ms).map(f => '<li>' + esc(f) + '</li>').join('') + '</ul>') +
            caseSection(t('case.tech'), '<div class="tech-row">' + p.tech.map(x => '<span class="tech-tag">' + esc(x) + '</span>').join('') + '</div>') +
            caseSection(t('case.value'), '<p>' + esc(loc(cs.value)) + '</p>') +
            caseSection(t('case.status'), '<p>' + esc(loc(cs.statusNote)) + '</p>') +
            '<div class="case-links">' + demo +
            '<a class="text-link" href="' + contactHref + '" data-close-goto>' + t('case.cta') + '</a></div>'
        );
    }

    /* ---------- arkib projek (projek.html) ---------- */
    function renderFilters() {
        const root = document.getElementById('archiveFilters');
        if (!root || !HAS.projects) return;
        root.innerHTML = ARCHIVE_CATEGORIES.map(c =>
            '<button type="button" class="filter-btn' + (c.id === activeCat ? ' active' : '') +
            '" data-cat="' + esc(c.id) + '" aria-pressed="' + (c.id === activeCat) + '">' + esc(loc(c.label)) + '</button>'
        ).join('');
        root.querySelectorAll('.filter-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                activeCat = btn.dataset.cat;
                renderFilters();
                renderArchive();
            });
        });
    }

    function renderArchive() {
        const grid = document.getElementById('archiveGrid');
        const count = document.getElementById('archiveCount');
        if (!grid || !count || !HAS.projects) return;

        const visible = ARCHIVE_PROJECTS.filter(p => {
            const inCat = activeCat === 'all' || p.cat === activeCat;
            const hay = (p.name + ' ' + p.tech + ' ' + loc(p.desc)).toLowerCase();
            return inCat && hay.includes(searchTerm);
        });

        count.textContent = visible.length + ' ' + t('proj.count');

        if (!visible.length) {
            grid.innerHTML = '<p class="empty-note">' + t('proj.empty') + '</p>';
            return;
        }

        const catLabel = id => {
            const c = ARCHIVE_CATEGORIES.find(x => x.id === id);
            return c ? loc(c.label) : id;
        };

        grid.innerHTML = visible.map(p => {
            const initials = p.name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
            const visual = p.image
                ? '<img src="' + esc(p.image) + '" width="880" height="550" loading="lazy" alt="' + esc(p.name) + '">'
                : '<div class="arch-initial" aria-hidden="true">' + esc(initials) + '</div>';
            const demo = p.demo
                ? '<a href="' + esc(p.demo) + '" target="_blank" rel="noopener">' + t('proj.demo') + ' ' + ICON_EXT + '</a>'
                : '';
            return '<article class="arch-card">' +
                '<div class="arch-visual">' + visual + '</div>' +
                '<div class="arch-body">' +
                '<div class="arch-meta"><span class="tech-tag">' + esc(catLabel(p.cat)) + '</span>' +
                '<span class="tech-tag">' + esc(p.tech) + '</span></div>' +
                '<h4>' + esc(p.name) + '</h4>' +
                '<p>' + esc(loc(p.desc)) + '</p>' +
                (demo ? '<div class="arch-links">' + demo + '</div>' : '') +
                '</div></article>';
        }).join('');
    }

    const searchInput = document.getElementById('archiveSearch');
    if (searchInput) {
        searchInput.addEventListener('input', e => {
            searchTerm = e.target.value.trim().toLowerCase();
            renderArchive();
        });
    }

    // halaman utama: hanya pautan kategori + kiraan, arkib penuh di projek.html
    function renderArchiveTeaser() {
        const root = document.getElementById('archiveCats');
        if (!root || !HAS.projects) return;
        root.innerHTML = ARCHIVE_CATEGORIES.filter(c => c.id !== 'all').map(c => {
            const n = ARCHIVE_PROJECTS.filter(p => p.cat === c.id).length;
            if (!n) return '';
            return '<a class="chip" href="projek.html#arkib-' + encodeURIComponent(c.id) + '">' +
                esc(loc(c.label)) + '<span class="chip-count">' + n + '</span></a>';
        }).join('');
    }

    /* ---------- borang pertanyaan ---------- */
    const TYPE_LABELS = {
        training: { ms: 'Latihan / Bengkel', en: 'Training / Workshop' },
        consulting: { ms: 'Konsultasi Strategi', en: 'Strategy Consulting' },
        system: { ms: 'Sistem / Aplikasi Digital', en: 'Digital System / Application' },
        collab: { ms: 'Kerjasama Strategik', en: 'Strategic Collaboration' },
        speaking: { ms: 'Jemputan Penceramah', en: 'Speaking Invitation' }
    };

    const form = document.getElementById('enquiryForm');
    if (form) {
        const nameInput = form.querySelector('[name="nama"]');
        const nameError = document.getElementById('namaError');

        const setNameError = on => {
            if (!nameInput) return;
            nameInput.setAttribute('aria-invalid', String(on));
            if (nameError) nameError.textContent = on ? t('contact.nameError') : '';
        };
        if (nameInput) nameInput.addEventListener('input', () => setNameError(false));

        form.addEventListener('submit', e => {
            e.preventDefault();
            const data = new FormData(form);
            const nama = (data.get('nama') || '').toString().trim();
            const org = (data.get('organisasi') || '').toString().trim();
            const jenis = (data.get('jenis') || 'training').toString();
            const mesej = (data.get('mesej') || '').toString().trim();
            const via = (data.get('via') || 'whatsapp').toString();

            if (!nama) { setNameError(true); nameInput.focus(); return; }

            const jenisLabel = loc(TYPE_LABELS[jenis] || TYPE_LABELS.training);
            const lines = lang === 'en'
                ? ['Hello Cikgu KB,', '', 'Name: ' + nama]
                : ['Salam Cikgu KB,', '', 'Nama: ' + nama];
            if (org) lines.push((lang === 'en' ? 'Organisation: ' : 'Organisasi: ') + org);
            lines.push((lang === 'en' ? 'Enquiry: ' : 'Keperluan: ') + jenisLabel);
            if (mesej) lines.push('', mesej);
            const text = lines.join('\n').trim();

            if (via === 'email') {
                const subject = (lang === 'en' ? 'Enquiry: ' : 'Pertanyaan: ') + jenisLabel + ' — ' + nama;
                window.location.href = 'mailto:kbcimb@gmail.com?subject=' +
                    encodeURIComponent(subject) + '&body=' + encodeURIComponent(text);
            } else {
                window.open('https://wa.me/60133815817?text=' + encodeURIComponent(text), '_blank', 'noopener');
            }
        });
    }

    // pra-pilih jenis apabila CTA tertentu diklik (cth. Minta Proposal Latihan)
    document.querySelectorAll('[data-enquiry]').forEach(el => {
        el.addEventListener('click', () => {
            const select = document.getElementById('enquiryType');
            if (select) select.value = el.dataset.enquiry;
        });
    });

    /* ---------- menu mudah alih ---------- */
    const hamburger = document.querySelector('.hamburger');
    const navLinks = document.getElementById('navLinks');

    function setMenu(open) {
        if (!hamburger || !navLinks) return;
        navLinks.classList.toggle('open', open);
        document.body.classList.toggle('menu-open', open);
        hamburger.setAttribute('aria-expanded', String(open));
        hamburger.setAttribute('aria-label', open ? t('nav.close') : t('nav.open'));
        updateDock();
    }

    if (hamburger && navLinks) {
        hamburger.addEventListener('click', () => setMenu(!navLinks.classList.contains('open')));
        matchMedia('(max-width: 860px)').addEventListener('change', () => setMenu(false));
        navLinks.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setMenu(false)));
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && navLinks.classList.contains('open')) { setMenu(false); hamburger.focus(); }
        });
    }

    /* ---------- nav: bayang semasa skrol + seksyen aktif ---------- */
    const navbar = document.querySelector('.navbar');
    const sections = document.querySelectorAll('header[id], section[id]');
    // hanya pautan dalam-halaman (#id) dijejak; pautan halaman lain kekal dengan kelas aktif statik
    const spyAnchors = Array.from(document.querySelectorAll('.nav-links a')).filter(a => (a.getAttribute('href') || '').charAt(0) === '#');
    if ('IntersectionObserver' in window && sections.length && spyAnchors.length) {
        // Peratus rootMargin bergantung pada lebar. Gunakan tinggi sebenar untuk zon bacaan.
        let spy;
        function observeSections() {
            spy?.disconnect();
            const marker = Math.round(window.innerHeight * .4);
            spy = new IntersectionObserver(entries => {
                entries.forEach(entry => {
                    if (!entry.isIntersecting) return;
                    const id = entry.target.dataset.nav || entry.target.id;
                    spyAnchors.forEach(a => a.classList.toggle('active', a.hash === '#' + id));
                });
            }, { rootMargin: '-' + marker + 'px 0px -' + (window.innerHeight - marker - 2) + 'px 0px' });
            sections.forEach(s => spy.observe(s));
        }
        observeSections();
        window.addEventListener('resize', observeSections);
    }

    /* ---------- dok tindakan (mudah alih) ---------- */
    const dock = document.getElementById('ctaDock');
    let contactInView = false;

    function updateDock() {
        if (!dock) return;
        const blocked = contactInView || document.body.classList.contains('menu-open') || document.body.classList.contains('modal-open');
        const shown = window.scrollY > 520 && !blocked;
        dock.classList.toggle('show', shown);
        if (dock.inert === shown) dock.inert = !shown;
    }

    function onScroll() {
        if (navbar) navbar.classList.toggle('is-scrolled', window.scrollY > 12);
        updateDock();
    }
    window.addEventListener('scroll', onScroll, { passive: true });

    if (dock) {
        document.body.classList.add('has-dock');
        const contact = document.getElementById('hubungi');
        if (contact && 'IntersectionObserver' in window) {
            new IntersectionObserver(entries => {
                contactInView = entries[0].isIntersecting;
                updateDock();
            }, { threshold: 0.15 }).observe(contact);
        }
    }

    /* ---------- kalendar & acara ---------- */
    let eventFilter = 'all';
    let eventItems = [];
    let eventsState = 'loading';
    let eventsRequest;
    let renderedEventDay;

    function malaysiaDate() {
        return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
    }

    function eventStatus(event, today) {
        if (event.status === 'completed' || (event.endDate || event.date) < today) return 'completed';
        return event.registrationUrl ? 'open' : 'upcoming';
    }

    function eventDate(event) {
        if (loc(event.displayDate)) return loc(event.displayDate);
        const format = new Intl.DateTimeFormat(lang === 'ms' ? 'ms-MY' : 'en-MY', {
            day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
        });
        const start = new Date(event.date + 'T00:00:00Z');
        const end = event.endDate || event.date;
        return end === event.date ? format.format(start) : format.format(start) + ' – ' + format.format(new Date(end + 'T00:00:00Z'));
    }

    function posterUrl(event) {
        if (!/^\/api\/events\/poster\/[0-9a-f-]{36}$/.test(event.poster || '')) return '';
        return new URL(event.poster, window.EVENTS_API).href;
    }

    function eventPoster(event, full = false) {
        const url = posterUrl(event);
        if (!url) return '';
        const image = '<img class="event-poster" src="' + esc(url) + '" alt="' + esc(t('cal.poster') + ' ' + loc(event.title)) + '" loading="lazy" decoding="async">';
        return full ? '<a class="event-poster-link" href="' + esc(url) + '" target="_blank" rel="noopener">' + image + '</a>' : image;
    }

    function eventCta(event, status) {
        if (status === 'completed' || !event.registrationUrl) return '';
        let url;
        try { url = new URL(event.registrationUrl); } catch { return ''; }
        if (url.protocol !== 'https:' || url.username || url.password) return '';
        return '<a class="btn btn-solid btn-sm" data-event-cta href="' + esc(url.href) + '" target="_blank" rel="noopener">' +
            esc(loc(event.ctaLabel) || t('cal.register')) + ' ' + ICON_EXT + '</a>';
    }

    function shareEvent(event) {
        const eventUrl = new URL('https://cikgukb.my/');
        eventUrl.hash = 'acara-' + event.id;
        const message = [loc(event.title), eventDate(event), eventUrl.href].join('\n');
        const url = 'https://wa.me/?text=' + encodeURIComponent(message);
        return '<a class="btn btn-line btn-sm" href="' + esc(url) + '" target="_blank" rel="noopener">' +
            esc(t('cal.shareWhatsApp')) + '</a>';
    }

    function followEventLink() {
        const notice = document.getElementById('eventLinkNotice');
        const id = location.hash.slice(1);
        if (!id.startsWith('acara-') || eventsState !== 'ready') {
            notice.hidden = true;
            return;
        }
        const event = eventItems.find(item => 'acara-' + item.id === id);
        notice.hidden = Boolean(event);
        if (!event) {
            document.getElementById('kalendar').scrollIntoView();
            return;
        }
        if (!document.getElementById(id)) {
            eventFilter = 'all';
            renderEvents();
        }
        const card = document.getElementById(id);
        card.focus({ preventScroll: true });
        card.scrollIntoView();
    }

    function renderEventsFilter() {
        const row = document.getElementById('eventFilters');
        if (!row || row.children.length) return;
        row.innerHTML = ['all', 'upcoming', 'completed'].map(id =>
            '<button type="button" class="chip" data-event-cat="' + id + '"></button>'
        ).join('');
        row.addEventListener('click', event => {
            const button = event.target.closest('[data-event-cat]');
            if (!button) return;
            eventFilter = button.dataset.eventCat;
            renderEvents();
        });
    }

    function renderEvents() {
        const grid = document.getElementById('eventsGrid');
        if (!grid) return;
        const today = malaysiaDate();
        renderedEventDay = today;
        document.querySelectorAll('[data-event-cat]').forEach(button => {
            const id = button.dataset.eventCat;
            const active = id === eventFilter;
            button.textContent = t('cal.filter.' + id);
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
        const upcoming = eventItems.filter(event => eventStatus(event, today) !== 'completed')
            .sort((a, b) => a.date.localeCompare(b.date));
        const past = eventItems.filter(event => eventStatus(event, today) === 'completed')
            .sort((a, b) => (b.endDate || b.date).localeCompare(a.endDate || a.date));
        const events = eventFilter === 'upcoming' ? upcoming : eventFilter === 'completed' ? past : upcoming.concat(past);
        const note = document.getElementById('eventsEmpty');
        if (note) note.hidden = eventsState !== 'ready' || upcoming.length > 0 || eventFilter === 'completed';
        if (eventsState !== 'ready' || !events.length) {
            grid.innerHTML = '<p class="empty-note" role="status">' + esc(t(eventsState === 'ready' ? 'cal.none' : 'cal.' + eventsState)) + '</p>';
            return;
        }

        grid.innerHTML = events.map(event => {
            const status = eventStatus(event, today);
            const location = loc(event.location);
            return '<article id="acara-' + esc(event.id) + '" tabindex="-1" class="event-card">' +
                eventPoster(event) +
                '<div class="event-top">' +
                '<time class="event-date-badge" datetime="' + esc(event.date) + '">' + esc(eventDate(event)) + '</time>' +
                '<span class="event-status-tag is-' + status + '">' + esc(t('cal.status.' + status)) + '</span></div>' +
                '<h3 class="event-title">' + esc(loc(event.title)) + '</h3>' +
                (event.time || location ? '<p class="event-meta-list">' + esc([event.time, location].filter(Boolean).join(' · ')) + '</p>' : '') +
                (loc(event.summary) ? '<p class="event-summary">' + esc(loc(event.summary)) + '</p>' : '') +
                '<div class="event-actions"><button type="button" class="btn btn-line btn-sm" data-event-detail="' +
                esc(event.id) + '">' + esc(t('cal.info')) + '</button>' + eventCta(event, status) + shareEvent(event) + '</div></article>';
        }).join('');

        grid.querySelectorAll('[data-event-detail]').forEach(button => {
            button.addEventListener('click', () => {
                const event = eventItems.find(item => item.id === button.dataset.eventDetail);
                if (event) openEventModal(event);
            });
        });
    }

    function openEventModal(event) {
        if (!caseBody || !modal) return;
        const status = eventStatus(event, malaysiaDate());
        const highlights = loc(event.highlights);
        const info = (key, value) => value ? caseSection(t(key), '<p>' + esc(value) + '</p>') : '';
        const cta = eventCta(event, status);
        const content = '<span class="case-kicker mono" data-modal-event="' + esc(event.id) + '">' + esc(t('cal.status.' + status)) + ' · ' + esc(eventDate(event)) + '</span>' +
            '<h2 id="caseTitle" class="case-title">' + esc(loc(event.title)) + '</h2>' +
            eventPoster(event, true) + info('cal.time', event.time) + info('cal.venue', loc(event.venue) || loc(event.location)) +
            info('cal.audience', loc(event.targetAudience)) +
            (Array.isArray(highlights) && highlights.length ? caseSection(t('cal.highlights'), '<ul>' +
                highlights.map(value => '<li>' + esc(value) + '</li>').join('') + '</ul>') : '') +
            '<div class="case-links">' + cta + shareEvent(event) + '</div>';

        if (typeof openModal === 'function') {
            openModal(content);
            return;
        }
        caseBody.innerHTML = content;
        lastFocus = document.activeElement;
        modal.hidden = false;
        document.body.style.overflow = 'hidden';
        modal.querySelector('.case-close').focus();
    }

    async function loadEvents() {
        if (eventsRequest) return;
        const wasReady = eventsState === 'ready';
        eventsRequest = fetch(window.EVENTS_API, { signal: AbortSignal.timeout(10000) });
        try {
            const response = await eventsRequest;
            if (!response.ok) throw new Error('events');
            const { events } = await response.json();
            if (!Array.isArray(events)) throw new Error('events');
            if (eventsState === 'ready' && JSON.stringify(events) === JSON.stringify(eventItems)) return;
            eventItems = events;
            eventsState = 'ready';
        } catch {
            if (eventsState === 'ready') return;
            eventsState = 'unavailable';
        } finally {
            eventsRequest = null;
        }
        renderEvents();
        if (!wasReady && eventsState === 'ready') followEventLink();
        injectEventJsonLd();
    }

    function injectEventJsonLd() {
        document.getElementById('eventJsonLd')?.remove();
        if (!eventItems.length) return;
        const script = document.createElement('script');
        script.id = 'eventJsonLd';
        script.type = 'application/ld+json';
        script.textContent = JSON.stringify(eventItems.map(event => ({
            '@context': 'https://schema.org',
            '@type': 'Event',
            '@id': 'https://cikgukb.my/#acara-' + event.id,
            url: 'https://cikgukb.my/#acara-' + event.id,
            name: loc(event.title),
            description: loc(event.summary) || undefined,
            startDate: event.date,
            endDate: event.endDate || event.date,
            image: posterUrl(event) || undefined,
            location: loc(event.venue) || loc(event.location) ? {
                '@type': 'Place', name: loc(event.location) || loc(event.venue), address: loc(event.venue) || loc(event.location)
            } : undefined,
            organizer: { '@type': 'Organization', name: event.organizer || 'Cikgu KB', url: 'https://cikgukb.my/' }
        })));
        document.head.appendChild(script);
    }

    let blogCategory = 'all';
    let blogSearchTerm = '';

    function renderBlogFilter() {
        const row = document.getElementById('blogFilters');
        if (!row || !HAS.blog) return;

        const cats = [
            { id: 'all', labelKey: 'blog.filter.all' },
            { id: 'ai', labelKey: 'blog.filter.ai' },
            { id: 'marketing', labelKey: 'blog.filter.marketing' },
            { id: 'automation', labelKey: 'blog.filter.automation' },
            { id: 'strategy', labelKey: 'blog.filter.strategy' }
        ];

        row.innerHTML = cats.map(c => {
            const on = blogCategory === c.id;
            return '<button type="button" class="chip' + (on ? ' active' : '') + '" data-blog-cat="' + c.id + '" aria-pressed="' + on + '">' + t(c.labelKey) + '</button>';
        }).join('');

        row.querySelectorAll('[data-blog-cat]').forEach(btn => {
            btn.addEventListener('click', () => {
                blogCategory = btn.dataset.blogCat;
                renderBlogFilter();
                renderBlog();
            });
        });
    }

    // The initial HTML includes all cards and full Malay text without JavaScript.
    const translatedNodes = [...document.querySelectorAll('[data-en]')].map(el => [el, el.textContent]);
    const articleBody = document.querySelector('.blog-article-body');
    const englishBody = document.getElementById('englishBody');

    function translateContent() {
        translatedNodes.forEach(([el, ms]) => {
            el.textContent = lang === 'en' ? el.dataset.en : ms;
        });
        if (articleBody && englishBody && articleBody.lang !== lang) {
            const outgoing = document.createDocumentFragment();
            outgoing.append(...articleBody.childNodes);
            articleBody.append(englishBody.content);
            englishBody.content.append(outgoing);
            articleBody.lang = lang;
        }
        if (PAGE === 'article') {
            const title = document.querySelector('h1').textContent;
            document.title = title + ' | Cikgu KB';
            const url = document.querySelector('link[rel="canonical"]').href;
            document.querySelector('.blog-article-footer .btn-wa').href =
                'https://wa.me/?text=' + encodeURIComponent(title + '\n' + url);
        }
    }

    function renderBlog() {
        if (!HAS.blog) return;
        const term = blogSearchTerm.trim().toLowerCase();
        let visible = 0;
        document.querySelectorAll('#blogGrid .blog-card').forEach(card => {
            const matchCat = blogCategory === 'all' || card.dataset.category === blogCategory;
            const search = card.querySelector('.blog-title').textContent + ' ' +
                card.querySelector('.blog-excerpt').textContent + ' ' + card.dataset.tags;
            card.hidden = !matchCat || !search.toLowerCase().includes(term);
            if (!card.hidden) visible++;
        });
        const empty = document.getElementById('blogEmpty');
        if (empty) empty.hidden = visible > 0;
    }

    const blogSearchInput = document.getElementById('blogSearch');
    if (blogSearchInput) {
        blogSearchInput.addEventListener('input', e => {
            blogSearchTerm = e.target.value;
            renderBlog();
        });
    }

    // Previously shared blog.html#slug URLs still lead to the full article.
    function openArticleFromHash() {
        if (!HAS.blog || !location.hash) return;
        let slug;
        try { slug = decodeURIComponent(location.hash.slice(1)); } catch { return; }
        const href = '/artikel/' + slug + '.html';
        if ([...document.querySelectorAll('#blogGrid .blog-title a')].some(a => a.pathname === href)) {
            location.replace(href);
        }
    }

    /* ---------- testimoni (hanya dipapar jika ada data sah) ---------- */
    function renderTestimonials() {
        const section = document.getElementById('testimoni');
        const wall = document.getElementById('testimonialWall');
        if (!section || !wall) return;
        if (!HAS.testimonials) { section.hidden = true; return; }

        section.hidden = false;
        wall.innerHTML = TESTIMONIALS.map(q =>
            '<figure class="quote-card">' +
            '<blockquote>“' + esc(loc(q.quote)) + '”</blockquote>' +
            '<figcaption class="quote-who"><strong>' + esc(q.name) + '</strong>' +
            '<span>' + esc([loc(q.role), q.org].filter(Boolean).join(' · ')) + '</span></figcaption>' +
            '</figure>'
        ).join('');
    }

    /* ---------- reveal semasa skrol ---------- */
    function initReveals() {
        document.documentElement.classList.add('js');
        const items = document.querySelectorAll('.reveal:not(.in)');
        if (motionPreference.matches || !('IntersectionObserver' in window)) {
            items.forEach(el => el.classList.add('in'));
            return;
        }
        const io = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('in');
                    io.unobserve(entry.target);
                }
            });
        }, { rootMargin: '0px 0px -32px 0px' });
        items.forEach(el => io.observe(el));
    }

    /* ---------- kiraan naik statistik ---------- */
    function initCounters() {
        const nums = document.querySelectorAll('[data-count]');
        if (motionPreference.matches || !('IntersectionObserver' in window)) return;
        const io = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                const el = entry.target;
                io.unobserve(el);
                const target = Number(el.dataset.count);
                const suffix = el.dataset.suffix || '';
                const start = performance.now();
                const dur = 1200;
                const tick = now => {
                    const p = motionPreference.matches ? 1 : Math.min((now - start) / dur, 1);
                    const eased = 1 - Math.pow(1 - p, 3);
                    el.textContent = Math.round(target * eased).toLocaleString('en-US') + suffix;
                    if (p < 1) requestAnimationFrame(tick);
                };
                requestAnimationFrame(tick);
            });
        }, { threshold: 0.6 });
        nums.forEach(el => io.observe(el));
    }

    /* ---------- mula ---------- */
    document.querySelectorAll('.lang-btn').forEach(btn => {
        btn.addEventListener('click', () => applyLanguage(btn.dataset.lang));
    });

    document.querySelectorAll('[data-print]').forEach(btn => {
        btn.addEventListener('click', () => window.print());
    });

    applyLanguage(lang);
    if (document.getElementById('eventsGrid')) {
        loadEvents();
        window.addEventListener('hashchange', followEventLink);
        function updateEventDay() {
            if (renderedEventDay === malaysiaDate()) return;
            const focused = document.activeElement?.dataset.eventDetail;
            renderEvents();
            if (focused) {
                document.querySelectorAll('[data-event-detail]').forEach(button => {
                    if (button.dataset.eventDetail === focused) button.focus();
                });
            }
            const openEvent = modal?.querySelector('[data-modal-event]');
            const item = openEvent && eventItems.find(event => event.id === openEvent.dataset.modalEvent);
            if (item && eventStatus(item, renderedEventDay) === 'completed') {
                modal.querySelector('[data-event-cta]')?.remove();
                openEvent.textContent = t('cal.status.completed') + ' · ' + eventDate(item);
            }
        }
        window.setInterval(updateEventDay, 30000);
        window.addEventListener('focus', () => {
            updateEventDay();
            loadEvents();
        });
    }
    initReveals();
    initCounters();
    if (PAGE === 'projek' && location.hash.startsWith('#arkib-')) {
        document.getElementById('arkib')?.scrollIntoView();
    }
    onScroll();
    openArticleFromHash();
    window.addEventListener('hashchange', openArticleFromHash);
})();
