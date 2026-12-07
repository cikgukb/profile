(() => {
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    window.EVENTS_API = local ? 'http://127.0.0.1:8788/api/events' : 'https://cikgukb-events-api.kbcimb.workers.dev/api/events';
})();
