/* Gerakan di halaman utama. Kedudukan skrol kekal di bawah kawalan pelayar. */
(() => {
    'use strict';

    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const mouse = matchMedia('(hover: hover) and (pointer: fine)');
    const wide = matchMedia('(min-width: 861px) and (min-height: 510px)');
    const narrow = matchMedia('(max-width: 700px)');
    const clamp = n => Math.min(1, Math.max(0, n));
    const pad = n => String(n).padStart(2, '0');

    const nav = document.querySelector('.navbar');
    const progress = nav.querySelector('.scroll-progress');
    const hero = document.querySelector('.masthead');
    const name = hero.querySelector('.name-track');
    const portrait = hero.querySelector('.masthead-portrait');
    const orbit = hero.querySelector('.orbit');
    const work = hero.querySelector('.work-link');
    const disc = work.querySelector('.work-disc');
    const framework = document.getElementById('rangka');
    const plan = framework.querySelector('.plan');
    const layers = [...plan.querySelectorAll('.layer')];
    const curves = [...document.querySelectorAll('.curve')];
    const photos = document.querySelector('.workshops');
    const strips = [...photos.querySelectorAll('.photo-strip')];

    function centerDisc() {
        disc.style.transform = '';
    }
    work.addEventListener('pointermove', event => {
        if (reduce.matches || !mouse.matches || event.pointerType !== 'mouse') return;
        const box = work.getBoundingClientRect();
        const x = event.clientX - box.left - box.width / 2;
        const y = event.clientY - box.top - box.height / 2;
        disc.style.transform = `translate(${x * .18}px, ${y * .18}px)`;
    });
    work.addEventListener('pointerleave', centerDisc);
    work.addEventListener('blur', centerDisc);

    // Tanda setiap peringkat laluan kerjaya apabila dibaca buat kali pertama.
    if ('IntersectionObserver' in window) {
        const milestones = new IntersectionObserver(entries => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                entry.target.classList.add('passed');
                milestones.unobserve(entry.target);
            }
        }, {rootMargin: '0px 0px -100px 0px'});
        document.querySelectorAll('.path-list li').forEach(item => milestones.observe(item));
    }

    // Paparan berpasangan di desktop dan rel sentuh berkongsi butiran projek yang sama.
    const grid = document.getElementById('featuredGrid');
    const controls = document.querySelector('.project-controls');
    const previous = controls.querySelector('[data-prev]');
    const next = controls.querySelector('[data-next]');
    const counter = controls.querySelector('span');
    let cards = [];
    let rows = [];
    let current = -1;

    function select(index) {
        if (index < 0 || index >= cards.length || index === current) return;
        cards[current]?.classList.remove('current');
        cards[index].classList.add('current');
        current = index;
        previous.disabled = index === 0;
        next.disabled = index === cards.length - 1;
        counter.textContent = pad(index + 1) + ' / ' + pad(cards.length);
    }

    function bindProjects() {
        cards = [...grid.querySelectorAll('.feat-card')];
        if (!cards.length || !grid.querySelector('.feat-visual')) return;
        rows = cards.map(card => card.querySelector('.feat-body'));
        rows.forEach((row, index) => {
            row.querySelector('.feat-cat').dataset.number = pad(index + 1);
            row.addEventListener('pointermove', e => {
                if (wide.matches && mouse.matches && e.pointerType === 'mouse') select(index);
            });
            row.addEventListener('focusin', () => {
                if (wide.matches) select(index);
            });
        });
        grid.style.setProperty('--projects', cards.length);
        grid.classList.add('showcase');
        controls.hidden = cards.length < 2;
        current = -1;
        select(0);
        schedule();
    }

    function moveRail(step) {
        const card = cards[current + step];
        if (!card) return;
        const distance = card.getBoundingClientRect().left - grid.getBoundingClientRect().left;
        grid.scrollBy({
            left: distance - (grid.clientWidth - card.clientWidth) / 2,
            behavior: reduce.matches ? 'instant' : 'smooth'
        });
    }
    previous.addEventListener('click', () => moveRail(-1));
    next.addEventListener('click', () => moveRail(1));
    grid.addEventListener('scroll', schedule, {passive: true});
    grid.addEventListener('pointerleave', schedule);
    grid.addEventListener('projectsrendered', bindProjects);

    function nearestProject(height) {
        if (!rows.length || (!wide.matches && !narrow.matches)) return current;
        const bounds = grid.getBoundingClientRect();
        if (bounds.bottom < 0 || bounds.top > height) return current;
        if (narrow.matches) {
            const stride = cards[1]?.offsetLeft - cards[0].offsetLeft;
            return stride ? Math.round(grid.scrollLeft / stride) : 0;
        }
        const marker = (height + nav.offsetHeight) / 2;
        const index = rows.findIndex(row => row.getBoundingClientRect().bottom >= marker);
        return index < 0 ? rows.length - 1 : index;
    }

    // Kumpul bacaan geometri dahulu. Tiada gelung animasi semasa halaman pegun.
    let frame = 0;
    function schedule() {
        if (!frame) frame = requestAnimationFrame(update);
    }
    function update() {
        frame = 0;
        const height = window.innerHeight;
        const scroll = window.scrollY;
        const range = document.documentElement.scrollHeight - height;
        const project = nearestProject(height);
        const quiet = reduce.matches;
        const heroHeight = hero.offsetHeight;
        const gallery = quiet ? null : photos.getBoundingClientRect();
        const drawing = quiet ? null : plan.getBoundingClientRect();
        const section = quiet ? null : framework.getBoundingClientRect();
        const edges = quiet ? [] : curves.map(curve => curve.getBoundingClientRect().top);
        select(project);
        progress.style.transform = `scaleX(${clamp(scroll / (range || 1))})`;
        if (quiet) return;

        const spread = wide.matches
            ? clamp((height * .62 - section.top) / section.height)
            : clamp((height - drawing.top) / (drawing.height + height * .42));

        if (scroll <= heroHeight) {
            const ratio = clamp(scroll / heroHeight);
            name.style.transform = `translateX(${-86 * ratio}%)`;
            portrait.style.transform = `translateY(${18 * ratio}%)`;
            orbit.style.transform = `rotate(${ratio * 72}deg)`;
        }
        if (drawing.top < height && drawing.bottom > 0) {
            layers.forEach((layer, i) => {
                layer.style.transform = `translateY(${-i * (6 + 28 * spread)}px)`;
            });
        }
        edges.forEach((top, i) => {
            if (top > height || top < -120) return;
            curves[i].style.transform = `scaleY(${clamp((top / height - .28) / .65)})`;
        });
        if (gallery.top < height && gallery.bottom > 0) {
            const travel = (height - gallery.top) / (height + gallery.height) - .5;
            const amount = travel * (narrow.matches ? 48 : 22);
            strips[0].style.transform = `translateX(${-amount}%)`;
            strips[1].style.transform = `translateX(${amount}%)`;
        }
    }

    reduce.addEventListener('change', () => {
        centerDisc();
        [name, portrait, orbit, ...layers, ...curves, ...strips].forEach(el => el.style.transform = '');
        schedule();
    });
    window.addEventListener('scroll', schedule, {passive: true});
    window.addEventListener('resize', schedule);
    window.addEventListener('pageshow', schedule);
    if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(document.body);
    bindProjects();
    schedule();
})();
