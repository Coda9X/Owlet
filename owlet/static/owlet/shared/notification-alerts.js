/* One notification state drives the title, new-alert sound and unread reminder. */
(() => {
    const title = document.title;
    const reminderDelay = 5 * 60 * 1000;
    let unread = 0, latestId = 0, reminder, pendingSound = false, audioContext;

    function unlock() {
        if (!pendingSound || !unread) return;
        audioContext ||= new AudioContext();
        audioContext.resume().then(() => {
            if (pendingSound && unread) playAlert();
        }).catch(() => {});
    }
    function playAlert() {
        pendingSound = false;
        if (!window.AudioContext) return;
        audioContext ||= new AudioContext();
        if (audioContext.state !== 'running') {
            pendingSound = true;
            return;
        }
        const now = audioContext.currentTime;
        const master = audioContext.createGain();
        master.gain.setValueAtTime(0.2, now);
        master.connect(audioContext.destination);

        // The reference is a short, clean two-tone notification that rises in pitch.
        for (const note of [
            {start:0, end:0.15, from:770, to:920, level:0.45},
            {start:0.065, end:0.2, from:1080, to:1260, level:0.27}
        ]) {
            const oscillator = audioContext.createOscillator();
            const envelope = audioContext.createGain();
            const start = now + note.start, end = now + note.end;
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(note.from, start);
            oscillator.frequency.exponentialRampToValueAtTime(note.to, end);
            envelope.gain.setValueAtTime(0.0001, start);
            envelope.gain.exponentialRampToValueAtTime(note.level, start + 0.009);
            envelope.gain.exponentialRampToValueAtTime(0.0001, end);
            oscillator.connect(envelope).connect(master);
            oscillator.start(start);
            oscillator.stop(end + 0.015);
        }
    }
    function scheduleReminder() {
        clearTimeout(reminder);
        if (unread) reminder = setTimeout(() => {
            if (unread) { playAlert(); scheduleReminder(); }
        }, reminderDelay);
    }
    document.addEventListener('owlet:notification-unread', event => {
        const count = Math.max(0, Number(event.detail) || 0);
        const newest = Number(event.target.dataset.latestId) || 0;
        const isNew = count > 0 && (!unread || newest > latestId);
        unread = count;
        latestId = Math.max(latestId, newest);
        document.title = unread ? `${title} • ${unread}` : title;
        if (!unread) {
            pendingSound = false;
            clearTimeout(reminder);
        } else if (isNew) {
            playAlert();
            scheduleReminder();
        }
    });
    // Browsers may block the first sound until the user interacts with the page.
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
})();
