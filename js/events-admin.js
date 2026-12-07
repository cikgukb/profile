(() => {
    'use strict';

    const byId = id => document.getElementById(id);
    const api = window.EVENTS_API;
    const login = byId('eventLoginForm');
    const workspace = byId('eventWorkspace');
    const editor = byId('eventEditor');
    const form = byId('eventPublishForm');
    const list = byId('eventAdminList');
    const preview = byId('eventPosterPreview');
    const status = byId('eventFeedback');
    const formStatus = byId('eventFormFeedback');
    let token = '';
    let events = [];
    let item = null;
    let itemId = '';
    let objectUrl = '';
    let previewVersion = 0;
    let busy = false;

    async function request(path, options = {}, responseType = 'json') {
        const headers = new Headers(options.headers);
        if (token) headers.set('Authorization', 'Bearer ' + token);
        const response = await fetch(api + '/admin/' + path, {
            ...options, headers, signal: AbortSignal.timeout(30000)
        });
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            if (response.status === 401 && token) {
                signedIn('');
                login.elements.password.focus();
            }
            throw new Error(error.message || 'Permintaan gagal. Cuba lagi.');
        }
        if (response.status === 204) return;
        return responseType === 'blob' ? response.blob() : response.json();
    }

    function signedIn(nextToken) {
        token = nextToken;
        login.parentElement.hidden = Boolean(token);
        workspace.hidden = !token;
    }

    async function run(action, feedback = status) {
        if (busy) return;
        busy = true;
        const buttons = [...byId('eventsAdmin').querySelectorAll('button:not(:disabled)')];
        buttons.forEach(button => { button.disabled = true; });
        feedback.textContent = '';
        try {
            await action();
        } catch (error) {
            const target = token ? feedback : status;
            target.textContent = error.name === 'TimeoutError' || error instanceof TypeError
                ? 'Sambungan terputus. Semak senarai acara sebelum mencuba semula.'
                : error.message;
        } finally {
            buttons.forEach(button => { button.disabled = false; });
            busy = false;
        }
    }

    function setPreview(blob) {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = blob ? URL.createObjectURL(blob) : '';
        preview.hidden = !objectUrl;
        if (objectUrl) preview.src = objectUrl;
        else preview.removeAttribute('src');
    }

    async function updatePreview() {
        const version = ++previewVersion;
        setPreview(null);
        const file = form.elements.poster.files[0];
        if (file) {
            if (file.size <= 5 * 1024 * 1024 && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                setPreview(file);
                formStatus.textContent = '';
            } else formStatus.textContent = 'Pilih poster JPG, PNG atau WebP yang tidak melebihi 5 MB.';
            return;
        }
        if (!item?.poster) return;
        try {
            const blob = await request('poster/' + item.poster.split('/').at(-1), {}, 'blob');
            if (version === previewVersion) setPreview(blob);
        } catch (error) {
            if (version === previewVersion) formStatus.textContent = error.message;
        }
    }

    function openEditor(event = null) {
        item = event;
        itemId = event?.id || crypto.randomUUID();
        form.reset();
        formStatus.textContent = '';
        for (const name of ['title', 'location', 'summary', 'ctaLabel']) {
            form.elements[name].value = event?.[name]?.ms || '';
            form.elements[name + 'En'].value = event?.[name]?.en || '';
        }
        for (const name of ['date', 'endDate', 'time', 'registrationUrl']) {
            form.elements[name].value = event?.[name] || '';
        }
        if (event?.registrationUrl && !form.elements.ctaLabel.value) {
            form.elements.ctaLabel.value = 'Daftar Sekarang';
            form.elements.ctaLabelEn.value = 'Register Now';
        }
        if (event?.date === event?.endDate) form.elements.endDate.value = '';
        form.elements.poster.required = !event;
        const heading = byId('eventEditorHeading');
        heading.textContent = event ? 'Sunting Acara' : 'Tambah Acara';
        editor.hidden = false;
        heading.focus();
        updatePreview();
    }

    function closeEditor() {
        previewVersion++;
        setPreview(null);
        editor.hidden = true;
        form.reset();
        item = null;
        itemId = '';
    }

    function control(label, handler) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-line btn-sm';
        button.textContent = label;
        button.addEventListener('click', handler);
        return button;
    }

    function renderList() {
        const rows = events.toSorted((a, b) => b.date.localeCompare(a.date)).map(event => {
            const row = document.createElement('li');
            const info = document.createElement('div');
            const name = document.createElement('strong');
            name.textContent = event.title.ms;
            const state = document.createElement('p');
            state.textContent = event.date + ' · ' + (event.published ? 'Diterbitkan' : 'Ditarik balik');
            info.append(name, state);
            const actions = document.createElement('div');
            actions.className = 'event-admin-actions';
            actions.append(control('Sunting', () => openEditor(event)));
            if (event.published) actions.append(control('Tarik balik', () => {
                if (!window.confirm('Tarik balik acara ini daripada laman awam?')) return;
                run(async () => {
                    const saved = await request('items/' + event.id, {
                        method: 'DELETE', headers: { 'If-Match': String(event.revision) }
                    });
                    updateList(saved);
                    if (item?.id === saved.id) item = saved;
                    status.textContent = 'Acara berjaya ditarik balik.';
                });
            }));
            row.append(info, actions);
            return row;
        });
        list.replaceChildren(...rows);
        if (!rows.length) {
            const empty = document.createElement('li');
            empty.textContent = 'Belum ada acara.';
            list.append(empty);
        }
    }

    function updateList(saved) {
        events = [...events.filter(event => event.id !== saved.id), saved];
        renderList();
    }

    async function loadEvents() {
        ({ events } = await request('items'));
        renderList();
    }

    login.addEventListener('submit', event => {
        event.preventDefault();
        run(async () => {
            const { token: session } = await request('session', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: login.elements.password.value })
            });
            login.reset();
            signedIn(session);
            await loadEvents();
            if (!editor.hidden) byId('eventEditorHeading').focus();
            else byId('eventListHeading').focus();
        });
    });

    byId('eventLogout').addEventListener('click', () => run(async () => {
        await request('session', { method: 'DELETE' });
        signedIn('');
        events = [];
        list.replaceChildren();
        closeEditor();
        login.elements.password.focus();
    }));

    byId('reloadEvents').addEventListener('click', () => run(loadEvents));
    byId('newEvent').addEventListener('click', () => openEditor());
    byId('cancelEvent').addEventListener('click', () => {
        closeEditor();
        byId('newEvent').focus();
    });
    form.elements.poster.addEventListener('change', updatePreview);

    form.addEventListener('submit', event => {
        event.preventDefault();
        run(async () => {
            const data = new FormData(form);
            data.set('revision', String(item?.revision || 0));
            const saved = await request('items/' + itemId, { method: 'PUT', body: data });
            updateList(saved);
            closeEditor();
            status.textContent = 'Acara berjaya diterbitkan.';
            byId('newEvent').focus();
        }, formStatus);
    });
})();
