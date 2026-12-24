/* One notification state drives the title, new-alert sound and unread reminder. */
(() => {
    const soundUrl = document.currentScript.dataset.soundUrl;
    const title = document.title;
    const reminderDelay = 5 * 60 * 1000;
    const sound = new Audio(soundUrl);
    sound.volume = 0.35;
    sound.preservesPitch = false;
    sound.webkitPreservesPitch = false;
    sound.playbackRate = 1.56;
    let unread = 0, latestId = 0, reminder, pendingSound = false;

    function unlock() {
        if (!pendingSound || !unread) return;
        playAlert();
    }
    function playAlert() {
        pendingSound = false;
        sound.currentTime = 0;
        const playback = sound.play();
        playback?.catch(error => {
            if (error.name === 'NotAllowedError' && unread) pendingSound = true;
        });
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
