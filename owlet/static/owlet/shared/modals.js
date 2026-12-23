/* Dismiss only when the pointer starts and ends on the backdrop. */
(() => {
    let pressedBackdrop = null;

    function backdropAt(event) {
        const target = event.target;
        if (!(target instanceof Element)) return null;
        if (target.matches('.modal.is-open > .overlay')) return target;
        if (target instanceof HTMLDialogElement && target.open) {
            const rect = target.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right ||
                event.clientY < rect.top || event.clientY > rect.bottom) return target;
        }
        return null;
    }

    document.addEventListener('pointerdown', event => {
        pressedBackdrop = event.isPrimary && event.button === 0 ? backdropAt(event) : null;
    }, true);
    document.addEventListener('pointercancel', () => { pressedBackdrop = null; }, true);
    document.addEventListener('click', event => {
        const backdrop = backdropAt(event);
        const pressed = pressedBackdrop;
        pressedBackdrop = null;
        if (!backdrop) return;
        if (backdrop !== pressed) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (backdrop instanceof HTMLDialogElement) {
            event.preventDefault();
            event.stopImmediatePropagation();
            backdrop.close();
        }
        // Existing custom modal handlers process their .overlay[data-close].
    }, true);
})();
