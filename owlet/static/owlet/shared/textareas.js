/* Enhance static and dynamically rendered textareas. */
(() => {
    const format = new Intl.NumberFormat("fa-IR");
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
    function enhanceCounter(field, wrapper) {
        const limit = Math.max(1, Math.min(1500, Number(field.dataset.limit || field.getAttribute("maxlength")) || 1500));
        // Enforce by Unicode code points, matching Python's len().
        field.removeAttribute("maxlength");
        const count = document.createElement("span");
        count.className = "ui-textarea__count"; count.setAttribute("aria-hidden", "true");
        const current = document.createElement("span"); current.className = "ui-textarea__number";
        const maximum = document.createElement("span"); maximum.textContent = " / " + format.format(limit);
        count.append(current, maximum); wrapper.append(count);
        let previous = null, shake;
        const length = value => Array.from(value).length;
        function update() {
            const value = length(field.value);
            wrapper.classList.toggle("is-at-limit", value >= limit);
            if (value === previous) return;
            PanelNumbers.set(current, format.format(value));
            previous = value;
        }
        function reject() {
            wrapper.classList.add("is-at-limit");
            if (reduceMotion.matches) return;
            shake?.cancel();
            shake = field.animate([{transform:"translateX(0)"}, {transform:"translateX(-2px)"},
                {transform:"translateX(2px)"}, {transform:"translateX(-1px)"}, {transform:"translateX(0)"}],
                {duration:180, easing:"ease-out"});
        }
        field.addEventListener("beforeinput", event => {
            if (!event.inputType.startsWith("insert") || event.isComposing || event.data == null) return;
            const selected = field.value.slice(field.selectionStart, field.selectionEnd);
            if (length(field.value) - length(selected) + length(event.data) > limit) {
                event.preventDefault(); reject();
            }
        });
        field.addEventListener("paste", event => {
            const text = event.clipboardData?.getData("text");
            if (text == null) return;
            const selected = field.value.slice(field.selectionStart, field.selectionEnd);
            if (length(field.value) - length(selected) + length(text) > limit) {
                event.preventDefault(); reject();
            }
        });
        function onInput(event) {
            if (event?.isComposing) { update(); return; }
            if (length(field.value) > limit) {
                field.value = Array.from(field.value).slice(0, limit).join(""); reject();
            }
            update();
        }
        field.addEventListener("input", onInput);
        field.addEventListener("compositionend", () => onInput());
        update();
    }
    function enhance(root) {
        const selector = "textarea, input[data-single-line]";
        const fields = [...(root.matches?.(selector) ? [root] : []), ...root.querySelectorAll(selector)];
        for (const field of fields) {
            if (field.parentElement?.classList.contains("ui-textarea")) continue;
            const wrapper = document.createElement("span");
            wrapper.className = "ui-textarea";
            if (field.matches("input[data-single-line]")) wrapper.classList.add("ui-textarea--single");
            wrapper.style.setProperty("--textarea-lines", String(Math.max(1, Math.min(20, Number(field.getAttribute("rows")) || 1))));
            field.before(wrapper); wrapper.append(field);
            if (field.matches("input[data-single-line]")) {
                PanelText.bindSingleLine(field);
                enhanceCounter(field, wrapper);
                continue;
            }
            const grip = document.createElement("span");
            grip.className = "ui-textarea__grip"; grip.tabIndex = 0;
            grip.setAttribute("role", "slider");
            grip.setAttribute("aria-label", "تغییر ارتفاع کادر متن");
            grip.setAttribute("aria-orientation", "vertical");
            grip.setAttribute("aria-valuemin", "40");
            grip.setAttribute("aria-valuemax", "2000");
            grip.setAttribute("aria-valuenow", String(Math.round(field.getBoundingClientRect().height) || 43));
            wrapper.append(grip);
            enhanceCounter(field, wrapper);
            let startY, startHeight;
            function resize(height) {
                const value = Math.max(40, Math.min(2000, Math.round(height)));
                field.style.height = value + "px";
                grip.setAttribute("aria-valuenow", String(value));
            }
            grip.addEventListener("pointerdown", event => {
                if (field.disabled || field.readOnly || event.button !== 0) return;
                event.preventDefault();
                startY = event.clientY; startHeight = field.getBoundingClientRect().height;
                grip.setPointerCapture(event.pointerId);
            });
            grip.addEventListener("pointermove", event => {
                if (grip.hasPointerCapture(event.pointerId)) resize(startHeight + event.clientY - startY);
            });
            grip.addEventListener("keydown", event => {
                if (field.disabled || field.readOnly || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
                event.preventDefault();
                resize(field.getBoundingClientRect().height + (event.key === "ArrowDown" ? 20 : -20));
            });
        }
    }
    enhance(document);
    new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes)
            if (node instanceof Element && node.isConnected) enhance(node);
    }).observe(document.body, {childList:true, subtree:true});
})();
