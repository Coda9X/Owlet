/* Shared per-digit rolling numbers. */
window.PanelNumbers = (() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const digit = char => {
        const code = char.codePointAt(0);
        for (const zero of [48, 0x660, 0x6f0]) if (code >= zero && code < zero + 10) return code - zero;
        return null;
    };
    function set(element, value) {
        const chars = Array.from(String(value));
        const previous = Array.from(element.children).map(slot => slot.dataset.char);
        if (previous.join('') === chars.join('')) return;
        const slots = chars.map((char, index) => {
            const slot = document.createElement('span');
            slot.className = 'number-roll__slot'; slot.dataset.char = char;
            const glyph = document.createElement('span');
            glyph.className = 'number-roll__glyph'; glyph.textContent = char; slot.append(glyph);
            const old = previous[previous.length - chars.length + index];
            const before = old == null ? null : digit(old), after = digit(char);
            if (!reduced.matches && before != null && after != null && before !== after) {
                const direction = after > before ? 1 : -1;
                const outgoing = document.createElement('span');
                outgoing.className = 'number-roll__out'; outgoing.textContent = old; slot.append(outgoing);
                glyph.animate([{transform:`translateY(${-direction * 100}%)`, opacity:.35}, {transform:'translateY(0)', opacity:1}],
                    {duration:220, easing:'cubic-bezier(.22,1,.36,1)'});
                const animation = outgoing.animate([{transform:'translateY(0)', opacity:1}, {transform:`translateY(${direction * 100}%)`, opacity:.35}],
                    {duration:220, easing:'cubic-bezier(.22,1,.36,1)'});
                animation.onfinish = () => outgoing.remove();
            }
            return slot;
        });
        element.replaceChildren(...slots);
    }
    return {set};
})();
