(() => {
  "use strict";
  let serial = 0;
  const chevron = '<svg class="cselect__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
  function enhance(native) {
    if (native.dataset.sharedSelect || native.multiple || native.size > 1) return;
    native.dataset.sharedSelect = "true";
    const root = document.createElement("div");
    root.className = "cselect";
    const trigger = document.createElement("button");
    trigger.type = "button"; trigger.className = "cselect__trigger";
    trigger.innerHTML = '<span class="cselect__value"></span>' + chevron;
    const labelNode = native.labels?.[0]?.cloneNode(true);
    labelNode?.querySelectorAll("select").forEach(node => node.remove());
    const label = native.getAttribute("aria-label") || labelNode?.textContent.trim();
    if (label) trigger.setAttribute("aria-label", label);
    const menu = document.createElement("div");
    menu.className = "cselect__menu"; menu.id = "owlet-select-" + (++serial);
    trigger.setAttribute("aria-controls", menu.id); trigger.setAttribute("aria-expanded", "false");
    native.before(root); root.append(native, trigger, menu); native.hidden = true;
    function close() {
      root.classList.remove("is-open", "opens-up"); trigger.setAttribute("aria-expanded", "false");
    }
    function sync() {
      trigger.querySelector(".cselect__value").textContent = native.selectedOptions[0]?.textContent || "";
      trigger.disabled = native.disabled;
      menu.replaceChildren();
      Array.from(native.options).forEach((option, index) => {
        if (option.hidden) return;
        const button = document.createElement("button");
        button.type = "button"; button.className = "cselect__option";
        button.textContent = option.textContent; button.disabled = option.disabled || !!option.parentElement?.disabled;
        button.classList.toggle("is-selected", index === native.selectedIndex);
        button.addEventListener("click", event => {
          event.stopPropagation();
          const changed = native.selectedIndex !== index;
          native.selectedIndex = index; sync(); close(); trigger.focus();
          if (changed) {
            native.dispatchEvent(new Event("input", {bubbles:true}));
            native.dispatchEvent(new Event("change", {bubbles:true}));
          }
        });
        menu.append(button);
      });
    }
    function open() {
      document.querySelectorAll(".cselect.is-open").forEach(other => {
        if (other !== root) other.querySelector(".cselect__trigger")?.click();
      });
      const rect = trigger.getBoundingClientRect();
      root.classList.toggle("opens-up", innerHeight - rect.bottom < Math.min(menu.scrollHeight, 280) + 10 && rect.top > innerHeight - rect.bottom);
      root.classList.add("is-open"); trigger.setAttribute("aria-expanded", "true");
      if (root.closest(".modal")) {
        const height = menu.offsetHeight;
        menu.style.width = rect.width + "px";
        menu.style.left = Math.max(8, Math.min(rect.left, innerWidth - rect.width - 8)) + "px";
        menu.style.top = (innerHeight - rect.bottom >= height + 10 ? rect.bottom + 5 : Math.max(8, rect.top - height - 5)) + "px";
      }
      menu.querySelector(".is-selected:not(:disabled)")?.focus();
    }
    trigger.addEventListener("click", event => {
      event.preventDefault(); event.stopPropagation();
      if (root.classList.contains("is-open")) close(); else open();
    });
    root.addEventListener("click", event => { if (event.target !== native) event.stopPropagation(); });
    root.addEventListener("keydown", event => {
      if (event.key === "Escape" && root.classList.contains("is-open")) {
        event.preventDefault(); event.stopPropagation(); close(); trigger.focus(); return;
      }
      if (event.key === "Tab") { close(); return; }
      if (!["ArrowDown","ArrowUp","Home","End"].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      if (!root.classList.contains("is-open")) { open(); return; }
      const buttons = [...menu.querySelectorAll("button:not(:disabled)")];
      const index = buttons.indexOf(document.activeElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 :
        (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    });
    root.addEventListener("focusout", event => { if (!root.contains(event.relatedTarget)) close(); });
    document.addEventListener("pointerdown", event => { if (!root.contains(event.target)) close(); });
    native.addEventListener("change", sync);
    native.addEventListener("invalid", event => { event.preventDefault(); trigger.focus(); });
    native.form?.addEventListener("reset", () => setTimeout(sync, 0));
    new MutationObserver(sync).observe(native, {attributes:true, childList:true, subtree:true, characterData:true, attributeFilter:["disabled","selected","label"]});
    sync();
  }
  function scan(node) {
    if (node.nodeType !== 1 && node !== document) return;
    if (node.matches?.("select")) enhance(node);
    node.querySelectorAll("select").forEach(enhance);
  }
  window.OwletSelect = {enhance};
  scan(document);
  new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(scan)))
    .observe(document.documentElement, {childList:true, subtree:true});

  // Keep the legacy filter triggers in sync with their existing state handlers.
  function watchLegacy(root) {
    if (root.dataset.selectWatched) return;
    const trigger = root.querySelector(".cselect__trigger");
    const menu = root.querySelector(".cselect__menu");
    if (!trigger || !menu) return;
    root.dataset.selectWatched = "true";
    new MutationObserver(() => {
      const open = root.classList.contains("is-open");
      trigger.setAttribute("aria-expanded", String(open));
      if (!open || root.closest(".modal")) return;
      const rect = trigger.getBoundingClientRect();
      const up = innerHeight - rect.bottom < Math.min(menu.scrollHeight, 280) + 10 && rect.top > innerHeight - rect.bottom;
      if (root.classList.contains("opens-up") !== up) root.classList.toggle("opens-up", up);
    }).observe(root, {attributes:true, attributeFilter:["class"]});
  }
  document.querySelectorAll(".cselect").forEach(watchLegacy);
  new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
    if (node.nodeType !== 1) return;
    if (node.matches(".cselect")) watchLegacy(node);
    node.querySelectorAll(".cselect").forEach(watchLegacy);
  }))).observe(document.documentElement, {childList:true, subtree:true});

  // Existing filter controls retain their application-specific click handlers.
  document.addEventListener("keydown", event => {
    const root = event.target.closest(".cselect:not(:has(select))");
    if (!root) return;
    const trigger = root.querySelector(".cselect__trigger");
    const options = [...root.querySelectorAll(".cselect__option:not(:disabled)")];
    if (event.key === "Escape" && root.classList.contains("is-open")) {
      event.preventDefault(); event.stopPropagation(); trigger.click(); trigger.focus(); return;
    }
    if (event.key === "Tab") {
      if (root.classList.contains("is-open")) trigger.click();
      return;
    }
    if (!["ArrowDown","ArrowUp","Home","End"].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    if (!root.classList.contains("is-open")) trigger.click();
    const index = options.indexOf(document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 :
      index < 0 ? Math.max(0, options.findIndex(option => option.classList.contains("is-selected"))) :
      (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
    options[next]?.focus();
  });
})();
