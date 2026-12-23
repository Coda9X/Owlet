/* Shared normalization for single-line controls. */
(() => {
    const lineBreaks = /[\r\n\v\f\u001c-\u001e\u0085\u2028\u2029]+/g;
    const singleLine = value => String(value).replace(lineBreaks, "");
    function bindSingleLine(field) {
        function insert(text) {
            const value = singleLine(text);
            if (!field.dispatchEvent(new InputEvent("beforeinput", {bubbles:true, cancelable:true, inputType:"insertText", data:value}))) return;
            field.setRangeText(value, field.selectionStart, field.selectionEnd, "end");
            field.dispatchEvent(new Event("input", {bubbles:true}));
        }
        field.addEventListener("keydown", event => {
            if (event.key === "Enter" && !event.isComposing) event.preventDefault();
        });
        field.addEventListener("paste", event => {
            const text = event.clipboardData?.getData("text");
            if (text == null) return;
            event.preventDefault(); insert(text);
        });
        field.addEventListener("beforeinput", event => {
            if (event.inputType === "insertLineBreak" || event.inputType === "insertParagraph") {
                event.preventDefault(); return;
            }
            if (event.data != null && singleLine(event.data) !== event.data) {
                event.preventDefault(); insert(event.data);
            }
        });
        field.addEventListener("input", () => {
            const value = singleLine(field.value);
            if (value !== field.value) {
                const caret = singleLine(field.value.slice(0, field.selectionStart)).length;
                field.value = value; field.setSelectionRange(caret, caret);
            }
        });
        field.value = singleLine(field.value);
    }
    window.PanelText = {singleLine, bindSingleLine};
})();
