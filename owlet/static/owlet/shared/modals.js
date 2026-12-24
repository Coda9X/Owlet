/* Dismiss only when the pointer starts and ends on the backdrop. */
(() => {
    const closeIcon = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="' + document.currentScript.dataset.closeSprite + '"></use></svg>';
    function decorateClose(button) {
        if (button.dataset.modalCloseReady) return;
        button.dataset.modalCloseReady = '1';
        button.className = 'modal-close';
        button.setAttribute('aria-label', 'بستن');
        button.innerHTML = closeIcon;
    }
    function decorate(root) {
        const selector = '.modal__head [data-close], dialog > header [data-close]';
        if (root.matches?.(selector)) decorateClose(root);
        root.querySelectorAll(selector).forEach(decorateClose);
    }
    let nextId = 0;
    function createConfirm({title, message, confirmLabel = 'تأیید حذف', parent = document.body}) {
        const dialog = document.createElement('dialog');
        dialog.className = 'modal-confirm';
        dialog.setAttribute('role', 'alertdialog');
        const id = 'panel-confirm-' + (++nextId);
        dialog.setAttribute('aria-labelledby', id + '-title');
        dialog.setAttribute('aria-describedby', id + '-message');
        dialog.innerHTML = '<header><h2></h2><button type="button" data-close></button></header>' +
            '<div class="modal-confirm__body"><p></p><p class="gallery-error" role="alert"></p></div>' +
            '<footer class="modal-confirm__foot"><button type="button" class="btn btn--danger" data-confirm data-modal-action></button>' +
            '<button type="button" class="btn btn--secondary" data-cancel autofocus>انصراف</button></footer>';
        const titleNode = dialog.querySelector('h2'); titleNode.id = id + '-title'; titleNode.textContent = title;
        const messageNode = dialog.querySelector('p'); messageNode.id = id + '-message'; messageNode.textContent = message;
        dialog.querySelector('[data-confirm]').textContent = confirmLabel;
        decorate(dialog);
        dialog.querySelectorAll('[data-close], [data-cancel]').forEach(button => button.onclick = () => dialog.close());
        dialog.addEventListener('close', () => setTimeout(() => dialog.remove(), 260), {once:true});
        parent.append(dialog); dialog.showModal();
        return dialog;
    }
    window.PanelModals = {createConfirm, closeIcon};
    window.PanelModals.alert = (message, title = 'خطا') => {
        const dialog = createConfirm({title, message, confirmLabel:'بستن'});
        dialog.setAttribute('role', 'alertdialog');
        const action = dialog.querySelector('[data-confirm]');
        action.className = 'btn btn--secondary';
        action.onclick = () => dialog.close();
        dialog.querySelector('[data-cancel]').hidden = true;
        action.focus();
        return dialog;
    };
    decorate(document);
    new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes)
            if (node instanceof Element && node.isConnected) decorate(node);
    }).observe(document.body, {childList:true, subtree:true});
    document.addEventListener('keydown', event => {
        if (document.querySelector('dialog[open]')) return;
        const modal = document.querySelector('.modal.is-open');
        if (!modal) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            modal.querySelector('.modal__head [data-close]')?.click();
        } else if (event.key === 'Tab') {
            const items = [...modal.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')]
                .filter(item => item.getClientRects().length && getComputedStyle(item).visibility !== 'hidden');
            if (!items.length) return;
            const first = items[0], last = items[items.length - 1];
            if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
                event.preventDefault(); last.focus();
            } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
                event.preventDefault(); first.focus();
            }
        }
    });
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
