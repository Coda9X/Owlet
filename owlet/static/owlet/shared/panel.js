const app = document.querySelector("#app");
const brokenSprite = document.currentScript?.dataset.brokenSprite;
const brokenIcon = name => '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="' +
    esc(brokenSprite) + '#' + name + '"></use></svg>';
const root = document.documentElement;
const side = document.querySelector("#sideNav");
const fa = value => String(value).replace(/\d/g, digit => "۰۱۲۳۴۵۶۷۸۹"[digit]);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[c]);
const link = (url, label, cls = "") => '<a data-route class="' + cls + '" href="' + esc(url) + '">' + esc(label) + '</a>';
const field = (name, label, type = "text", value = "") =>
    '<div class="field"><label class="field__label">' + esc(label) + '</label><input class="input" name="' + name +
    '" type="' + type + '" value="' + esc(value) + '"' + (type === "checkbox" && value ? " checked" : "") + '></div>';
const form = (fields, label, action) =>
    '<form data-action="' + action + '">' + fields + '<button class="btn btn--primary">' + label +
    '</button><p class="error" role="alert"></p></form>';
let current = null;
let revision = 0;
let listRevision = 0;
let searchTimer;
let usersTableObserver;
function fitUserTableText(table) {
    table.querySelectorAll("[data-ellipsis]").forEach(node => {
        const full = node.dataset.fullText ??= node.textContent;
        if (!node.clientWidth) return;
        node.textContent = full;
        if (node.scrollWidth <= node.clientWidth) {
            node.removeAttribute("title");
            return;
        }
        node.title = full;
        const chars = Array.from(full);
        let low = 0, high = chars.length;
        while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            node.textContent = chars.slice(0, mid).join("").trimEnd() + "..";
            if (node.scrollWidth <= node.clientWidth) low = mid;
            else high = mid - 1;
        }
        node.textContent = chars.slice(0, low).join("").trimEnd() + "..";
    });
}
function watchUsersTable(body) {
    const table = body.closest("table");
    if (!table) return;
    usersTableObserver?.disconnect();
    usersTableObserver = new ResizeObserver(() => fitUserTableText(table));
    usersTableObserver.observe(table);
    fitUserTableText(table);
    document.fonts?.ready.then(() => { if (table.isConnected) fitUserTableText(table); });
}
const csrf = () => document.cookie.split("; ").find(item => item.startsWith("csrftoken="))?.split("=")[1] || "";
const loadingDelay = 150;
async function api(path, method = "GET", data) {
    const response = await fetch("/panel/api/" + path, {
        method, credentials: "same-origin",
        headers: {"Content-Type": "application/json", "X-CSRFToken": csrf()},
        body: data === undefined ? undefined : JSON.stringify(data)
    });
    if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("درخواست پذیرفته نشد");
    const body = await response.json();
    if (!response.ok) {
        const messages = body.error && typeof body.error === "object" && !Array.isArray(body.error)
            ? body.error : null;
        const error = new Error(typeof body.error === "string" ? body.error :
            messages ? Object.values(messages).flat().map(item => item.message || item).join("\n") :
            Array.isArray(body.error) ? body.error.join("\n") : "درخواست انجام نشد.");
        error.fields = messages;
        throw error;
    }
    return body;
}
function go(path, replace = false) {
    path = path.replace(/^\/panel\/users\/(?=\?|#|$)/, "/panel/users");
    history[replace ? "replaceState" : "pushState"]({}, "", path);
    render();
}
function syncTreeDots() {
    side.querySelectorAll("details > ul").forEach(tree => {
        const dot = tree.querySelector(":scope > .tree-dot-active");
        const link = tree.querySelector(':scope > li > a[aria-current="page"]');
        if (!dot || !link || !link.getClientRects().length) return;
        const y = link.parentElement.offsetTop + link.offsetHeight / 2 - 4.5;
        dot.style.setProperty("--dot-y", y + "px");
    });
}
function updatePageTitle(title) {
    const heading = document.querySelector("#pageTitle");
    if (heading.textContent === title) return;
    heading.getAnimations().forEach(animation => animation.cancel());
    heading.textContent = title;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && heading.animate) {
        heading.animate([{opacity:0, transform:"translateY(4px)"}, {opacity:1, transform:"none"}],
            {duration:250, easing:"cubic-bezier(.22, 1, .36, 1)"});
    }
}
function navigation() {
    document.querySelector("#galleryHeaderCount").hidden = location.pathname !== "/panel/gallery/";
    const users = location.pathname === "/panel/users" || location.pathname.startsWith("/panel/users/");
    document.body.classList.toggle("signed-out", !current);
    document.querySelector("#usersStyles").disabled = !users;
    const pageTitle = location.pathname === "/panel/gallery/" ? "گالری" :
        location.pathname === "/panel/settings/operations/" ? "عملیات" :
        location.pathname === "/panel/users/roles/" ? "دسترسی" : users ? "کاربران" :
        location.pathname.includes("password") ? "تغییر رمز" : "داشبورد";
    side.querySelectorAll("a").forEach(a => {
        const active = a.pathname === (location.pathname === "/panel/settings/operations/" ? location.pathname : location.pathname === "/panel/gallery/" ? "/panel/gallery/" : location.pathname === "/panel/users/roles/" ? "/panel/users/roles/" : users ? "/panel/users" : "/panel/");
        if (active) {
            a.setAttribute("aria-current", "page");
            a.setAttribute("aria-disabled", "true");
            a.tabIndex = -1;
        } else {
            a.removeAttribute("aria-current");
            a.removeAttribute("aria-disabled");
            a.removeAttribute("tabindex");
        }
    });
    updatePageTitle(pageTitle);
    syncTreeDots();

    document.querySelector("#accountName").textContent = current?.username || "";
    document.querySelector("#accountEmail").textContent = current?.email || "";
    document.querySelector("#avatar").textContent = current?.username?.slice(0, 2) || "م";
    document.querySelector("#mobile-nav").checked = false;
}
side.addEventListener("toggle", () => requestAnimationFrame(syncTreeDots), true);
window.addEventListener("resize", syncTreeDots);
function mount(id) {
    app.replaceChildren(document.querySelector(id).content.cloneNode(true));
    app.querySelectorAll(".modal").forEach(modal => document.body.append(modal));
}
function errorView(error) {
    app.innerHTML = '<p class="error" role="alert">' + esc(error.message) + '</p>';
}
async function dashboard(token) {
    mount("#dashboardTemplate");
    const loading = setTimeout(() => {
        if (token === revision) app.classList.add("navigation-loading");
    }, loadingDelay);
    let data;
    try { data = await api("dashboard/"); }
    finally {
        clearTimeout(loading);
        if (token === revision) app.classList.remove("navigation-loading");
    }
    if (token === revision) app.classList.remove("navigation-loading");
    if (token !== revision) return;
    for (const [id, value] of Object.entries({totalUsers: data.counts.total, activeUsers: data.counts.active, staffUsers: data.counts.staff}))
        document.getElementById(id).textContent = fa(value);
    const max = Math.max(1, ...data.daily.map(day => day.count));
    const points = data.daily.map((day, index) => (index * 560 / 6) + "," + (160 - day.count / max * 140));
    document.querySelector("#registrationChart").innerHTML =
        '<g stroke="var(--border-default)"><path d="M0 30H560 M0 80H560 M0 130H560"/></g>' +
        '<polygon points="0,165 ' + points.join(" ") + ' 560,165" fill="var(--accent-soft)"/>' +
        '<polyline points="' + points.join(" ") + '" fill="none" stroke="var(--accent)" stroke-width="2.5"/>';
    const days = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
    document.querySelector("#chartLabels").innerHTML = data.daily.map(day => '<span>' +
        days[new Date(day.date + "T12:00:00Z").getUTCDay()] + '</span>').join("");
    document.querySelector("#recentUsers").innerHTML = data.recent.map(user =>
        '<div class="mini-row"><div class="mini-row-left"><span class="order-avatar">' + esc(user.username.slice(0, 2)) +
        '</span><div><strong>' + link("/panel/users/" + user.id + "/change/", user.username) +
        '</strong><small>' + esc(user.email) + '</small></div></div><span class="status-dot ' +
        (user.is_active ? "ok" : "warn") + '">' + (user.is_active ? "فعال" : "غیرفعال") + '</span></div>').join("");
}
const filterDefaults = {role:"all", verification:"all", created:"all", lastSeen:"all", sort:"newest"};
let selected = new Set();
let visibleIds = [];
let visibleUsernames = new Map();
let contactFilters = {phone:"", email:""};
const contactKind = value => value.endsWith("Phone") ? "phone" : "email";
let userPage = 1;
const icons = {
    change: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    active: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    inactive: '<circle cx="12" cy="12" r="10"/><line x1="8" y1="12" x2="16" y2="12"/>'
};
const svgIcon = name => name === "delete" ? PanelActions.trash : name === "change" ? PanelActions.pen : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
function initializeUsers() {
    decorateStatuses(document.querySelector("#app"));
    const params = new URLSearchParams(location.search);
    selected.clear();
    contactFilters = {phone:params.get("phone") || "", email:params.get("email") || ""};
    userPage = Math.max(1, Number(params.get("page")) || 1);
    document.querySelector("#userSearch").value = params.get("search") || "";
    document.querySelectorAll(".cselect[data-filter]").forEach(select => {
        const key = select.dataset.filter;
        const value = params.get(key) || filterDefaults[key];
        setFilter(select, value);
    });
    document.querySelectorAll("[data-contact]").forEach(input => { input.checked = input.dataset.contact === contactFilters[contactKind(input.dataset.contact)]; });
    updateFilterCount();
    return loadUsers(userPage, true);
}
function setFilter(select, value) {
    const options = [...select.querySelectorAll(".cselect__option")];
    const active = options.find(option => option.dataset.value === value) || options[0];
    select.dataset.value = active.dataset.value;
    select.querySelector(".cselect__value").replaceChildren(...Array.from(active.childNodes, node => node.cloneNode(true)));
    options.forEach(option => option.classList.toggle("is-selected", option === active));
    select.classList.remove("is-open");
    select.querySelector(".cselect__trigger").setAttribute("aria-expanded", "false");
}
function updateFilterCount() {
    const count = [...document.querySelectorAll(".cselect[data-filter]")].filter(select =>
        select.dataset.value !== filterDefaults[select.dataset.filter]).length + Number(Boolean(contactFilters.phone)) + Number(Boolean(contactFilters.email));
    const badge = document.querySelector("#activeFilterCount");
    if (badge) {
        badge.textContent = fa(count);
        badge.classList.toggle("is-visible", count > 0);
    }
}
function updateSelection() {
    const all = document.querySelector("#checkAll");
    if (!all) return;
    const count = visibleIds.filter(id => selected.has(id)).length;
    all.checked = visibleIds.length > 0 && count === visibleIds.length;
    all.indeterminate = count > 0 && count < visibleIds.length;
    document.querySelector("#bulkBar").classList.toggle("is-open", selected.size > 0);
    document.querySelector("#bulkText").textContent = fa(selected.size) + " کاربر انتخاب شده";
}
const roleLabels = {dev:"Dev", store_manager:"مدیر فروشگاه", admin:"ادمین", customer:"مشتری", user:"کاربر"};
const visitDate = new Intl.DateTimeFormat("fa-IR", {dateStyle:"medium", timeZone:"Asia/Tehran"});
const visitTime = new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-arabext", {
    year:"numeric", month:"2-digit", day:"2-digit", timeZone:"Asia/Tehran"
});
function numericVisitDate(value) {
    const parts = Object.fromEntries(visitTime.formatToParts(new Date(value)).map(part => [part.type, part.value]));
    return [parts.year, parts.month, parts.day].join("/");
}
function relativeVisit(value) {
    if (!value) return "هنوز وارد نشده";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
    if (seconds < 1) return "همین حالا";
    if (seconds < 60) return fa(seconds) + " ثانیه پیش";
    if (seconds < 3600) return fa(Math.floor(seconds / 60)) + " دقیقه پیش";
    if (seconds < 86400) return fa(Math.floor(seconds / 3600)) + " ساعت پیش";
    if (seconds < 4 * 86400) return fa(Math.floor(seconds / 86400)) + " روز پیش";
    return visitDate.format(date);
}
setInterval(() => {
    document.querySelectorAll("time.user-visit[datetime]").forEach(element => {
        element.textContent = relativeVisit(element.dateTime);
    });
}, 1000);
function userInitials(user) {
    const uppercaseLatin = value => value.replace(/[a-z]/g, letter => letter.toUpperCase());
    const first = (user.first_name || "").trim();
    const last = (user.last_name || "").trim();
    if (first) return uppercaseLatin(Array.from(first)[0] + (last ? "\u200c" + Array.from(last)[0] : ""));
    return uppercaseLatin(Array.from((user.username || "").trim())[0] || "");
}
function pagerMarkup(page, total, pageSize, itemLabel = "کاربر") {
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const start = total ? (page - 1) * pageSize + 1 : 0;
    const end = Math.min(total, page * pageSize);
    const arrow = points => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="' + points + '"/></svg>';
    const button = (n, label, disabled, active = false, aria = "") => '<button type="button" class="pager__btn tabular' +
        (active ? ' is-active' : '') + '" data-go="' + n + '"' + (disabled || active ? ' disabled' : '') +
        (active ? ' aria-current="page"' : '') +
        (aria ? ' aria-label="' + aria + '"' : '') + '>' + label + '</button>';
    let controls = button(page - 1, arrow("9 18 15 12 9 6"), page <= 1, false, "صفحه قبل");
    if (pages <= 5) {
        for (let n = 1; n <= pages; n++) controls += button(n, fa(n), false, n === page);
    } else {
        controls += button(1, fa(1), false, page === 1);
        if (page > 2) controls += '<span class="pager__dots" aria-hidden="true">•••</span>';
        controls += '<div class="pager__jump" data-jump-wrap><input class="pager__jump-input tabular" type="number" min="1" max="' +
            pages + '" value="' + page + '" aria-label="شماره صفحه"><button class="pager__jump-go" type="button" data-jump-btn><span>پرش</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/></svg></button></div>';
        if (page < pages - 1) controls += '<span class="pager__dots" aria-hidden="true">•••</span>';
        controls += button(pages, fa(pages), false, page === pages);
    }
    controls += button(page + 1, arrow("15 18 9 12 15 6"), page >= pages, false, "صفحه بعد");
    return '<div class="pager__meta"><span class="tabular">نمایش ' + fa(start) + '–' + fa(end) + ' از ' + fa(total) +
        ' ' + itemLabel + '</span><span class="pager__pill-info tabular">صفحه ' + fa(page) + ' از ' + fa(pages) +
        '</span></div><div class="pager__controls">' + controls + '</div>';
}

let userExportState = null;
function openUserExport(button) {
    const dialog = document.querySelector("#userExportDialog");
    if (!dialog || dialog.open) return;
    const form = dialog.querySelector("form");
    form.reset();
    const error = dialog.querySelector(".user-export-error");
    error.hidden = true;
    const params = new URLSearchParams(location.search);
    const state = {dialog, button, params, page:userPage};
    userExportState = state;
    const count = (scope, value) => {
        if (userExportState !== state) return;
        dialog.querySelector('[data-export-count="' + scope + '"]').textContent =
            value == null ? "—" : fa(value.toLocaleString("en-US")) + " کاربر";
    };
    count("page", visibleIds.length);
    dialog.querySelectorAll('[data-export-count="filtered"], [data-export-count="all"]').forEach(node => node.textContent = "…");
    const filtered = new URLSearchParams(params);
    filtered.set("page", 1);
    api("users/?" + filtered).then(data => count("filtered", data.total)).catch(() => count("filtered", null));
    api("users/?page=1").then(data => count("all", data.total)).catch(() => count("all", null));
    dialog.onclose = () => {
        if (userExportState === state) userExportState = null;
        if (button.isConnected) button.focus();
    };
    dialog.showModal();
}

async function submitUserExport(form) {
    const state = userExportState;
    if (!state || !state.dialog.open) return;
    const scope = form.elements.scope.value, format = form.elements.format.value;
    const submit = form.querySelector("#userExportSubmit"), error = form.querySelector(".user-export-error");
    if (submit.disabled) return;
    submit.disabled = true;
    error.hidden = true;
    try {
        const params = scope === "all" ? new URLSearchParams() : new URLSearchParams(state.params);
        const users = [];
        for (let page = scope === "page" ? state.page : 1; ; page++) {
            params.set("page", page);
            const data = await api("users/?" + params);
            if (userExportState !== state || !state.dialog.open) return;
            users.push(...data.users);
            if (scope === "page" || !data.more) break;
        }
        const rows = [["شناسه کاربر", "نام کاربری", "نام", "ایمیل", "تلفن", "نقش", "وضعیت", "تاریخ عضویت", "آخرین ورود"],
            ...users.map(user => [user.id, user.username, [user.first_name, user.last_name].filter(Boolean).join(" "),
                user.email, user.phone, roleLabels[user.role] || user.role, verificationMeta[user.verification]?.label || "",
                user.date_joined || "", user.last_login || ""])];
        window.OwletUserExport.download(format, rows, users, scope);
        state.dialog.close();
    } catch (_) {
        error.textContent = "خروجی آماده نشد. دوباره تلاش کنید.";
        error.hidden = false;
    } finally {
        submit.disabled = false;
    }
}

async function loadUsers(page = 1, navigation = false) {
    const token = ++listRevision;
    const search = document.querySelector("#userSearch");
    if (!search) return;
    userPage = page;
    const params = new URLSearchParams({page, search:search.value});
    document.querySelectorAll(".cselect[data-filter]").forEach(select => {
        if (select.dataset.value !== filterDefaults[select.dataset.filter]) params.set(select.dataset.filter, select.dataset.value);
    });
    for (const [key, value] of Object.entries(contactFilters)) if (value) params.set(key, value);
    const address = new URLSearchParams(params);
    if (page === 1) address.delete("page");
    if (!search.value.trim()) address.delete("search");
    history.replaceState({}, "", "/panel/users" + (address.size ? "?" + address : ""));
    const body = document.querySelector("#usersBody");
    const count = 20;
    const line = width => '<span class="skel skel--line" style="width:' + width + 'px"></span>';
    const row = '<tr class="user-skeleton-row" aria-hidden="true">' +
        '<td style="text-align:center"><span class="skel skel--check"></span></td>' +
        '<td><div class="user-cell"><span class="skel user-avatar"></span>' +
        '<div class="user-meta skel-meta">' + line(65) + line(48) + '</div></div></td>' +
        '<td>' + line(100) + '</td><td>' + line(76) + '</td><td style="text-align:center"><div class="row-actions">' +
        '<span class="skel skel--action"></span><span class="skel skel--action"></span></div></td></tr>';
    const loading = setTimeout(() => {
        if (token !== listRevision || !body.isConnected) return;
        body.setAttribute("aria-busy", "true");
        body.innerHTML = row.repeat(count);
    }, loadingDelay);
    updateFilterCount();
    try {
        const data = await api("users/?" + params);
        if (token !== listRevision || !document.querySelector("#usersBody")) return;
        document.querySelector("#usersBody").removeAttribute("aria-busy");
        visibleIds = data.users.map(user => user.id);
        visibleUsernames = new Map(data.users.map(user => [user.id, user.username]));
        document.querySelector("#usersBody").innerHTML = data.users.map(user => {
            const role = roleLabels[user.role] || roleLabels.user;
            const tone = user.role === "dev" ? "info" : user.is_staff ? "warning" : "neutral";
            const status = verificationMeta[user.verification] || verificationMeta.unverified;
            return '<tr><td style="text-align:center"><input class="checkbox row-check" type="checkbox" data-id="' + user.id + '"' +
                (selected.has(user.id) ? ' checked' : '') + ' aria-label="انتخاب کاربر"></td>' +
                '<td><div class="user-cell"><span class="user-avatar">' + esc(userInitials(user)) +
                '</span><div class="user-meta"><div class="user-heading"><span class="user-handle" dir="ltr" data-ellipsis>' + esc(user.username) +
                '</span><span class="user-separator" aria-hidden="true">•</span><span class="badge badge--' + tone +
                ' badge--plain badge--small' + (user.role === "dev" ? ' badge--latin' : '') +
                '"><span class="badge__label">' + esc(role) + '</span></span></div><div class="user-details">' +
                ((user.phone || user.email) ? '<span class="user-contact" dir="ltr" data-ellipsis>' + esc(user.phone ? displayPhone(user.phone) : user.email) + '</span>' : '') +
                '<span class="user-indicators"><span class="user-indicator" tabindex="0" role="img" aria-label="رمز دوم: خاموش" data-tip="رمز دوم: خاموش">' + brokenIcon("shield-keyhole-minimalistic") + '</span>' +
                '<span class="status-icon status-icon--' +
                status.key + '" tabindex="0" role="img" aria-label="' + status.label +
                '" data-tip="' + status.label + '">' + statusSvg(status.key) + '</span>' +
                '<span class="user-indicator" tabindex="0" role="img" aria-label="سوشال مدیا" data-tip="سوشال مدیا">' + brokenIcon("mention-square") + '</span></span></div>' +
                '</div></div></td>' +
                '<td><span class="user-name-text" data-ellipsis>' + esc([user.first_name, user.last_name].filter(Boolean).join(" ") || "—") + '</span></td>' +
                '<td><time class="user-visit" data-ellipsis' + (user.last_login ? ' datetime="' + esc(user.last_login) +
                    '" data-tip="' + esc(numericVisitDate(user.last_login)) + '"' : '') + '>' +
                    esc(relativeVisit(user.last_login)) + '</time></td>' +
                '<td style="text-align:center"><div class="row-actions">' + [["change","ویرایش"],["delete","حذف"]].map(([action,label]) =>
                    '<a data-route class="btn btn--ghost btn--icon btn--sm" href="/panel/users/' + user.id + '/' + action +
                    '/" data-tip="' + label + '" aria-label="' + label + '"' +
                    (action === "delete" ? ' style="color:var(--danger)"' : '') + '>' + svgIcon(action) + '</a>').join("") +
                '</div></td></tr>';
        }).join("");
        watchUsersTable(document.querySelector("#usersBody"));
        document.querySelector("#emptyState").classList.toggle("is-open", !data.users.length);
        for (const id of ["pagerTop", "pagerBottom"]) document.getElementById(id).innerHTML = pagerMarkup(page, data.total, data.page_size);
        updateSelection();
    } catch (error) {
        if (token === listRevision && document.querySelector("#usersBody")) errorView(error);
    } finally {
        clearTimeout(loading);
    }
}

function userFields(user, create) {
    return field("username", "نام کاربری", "text", user.username) +
        field("first_name", "نام", "text", user.first_name) +
        field("last_name", "نام خانوادگی", "text", user.last_name) +
        field("email", "ایمیل", "email", user.email) +
        field("is_active", "فعال", "checkbox", create || user.is_active) +
        field("is_staff", "دسترسی پنل", "checkbox", user.is_staff) +
        (current.is_superuser ? field("is_superuser", "مدیر سیستم", "checkbox", user.is_superuser) : "") +
        (create ? field("password", "رمز عبور", "password") : "");
}
async function render() {
    const token = ++revision;
    app.scrollTop = 0;
    document.querySelector(".workspace").scrollTop = 0;
    app.classList.remove("navigation-loading");
    document.querySelectorAll("body > .modal").forEach(modal => modal.remove());
    if (location.pathname === "/panel/users/")
        history.replaceState({}, "", "/panel/users" + location.search + location.hash);
    const path = location.pathname;
    navigation();
    if (!current && path !== "/panel/login/") {
        go("/panel/login/?next=" + encodeURIComponent(path), true);
        return;
    }
    if (path === "/panel/login/") {
        if (current) { go("/panel/", true); return; }
        app.innerHTML = "<h1>ورود به پنل</h1>" + form(field("username", "نام کاربری") +
            field("password", "رمز عبور", "password"), "ورود", "login");
        return;
    }
    try {
        if (path === "/panel/gallery/") {
            await OwletGallery.mount(app, {api, csrf, esc, fa, pagerMarkup});
            return;
        }
        if (path === "/panel/") { await dashboard(token); return; }
        if (path === "/panel/settings/operations/") { renderOperations(app); return; }
        if (path === "/panel/users/roles/") {
            app.innerHTML = '<section class="card role-overview">' +
                Object.entries(roleLabels).map(([code, name]) => '<div><span class="badge badge--info badge--plain">' +
                    esc(name) + '</span><p>' + (code === "dev" ? "سطح ۱۰ · دسترسی کامل دائمی" : "مجوزها تعریف نشده‌اند") +
                    '</p></div>').join("") + '</section>';
            return;
        }
        if (path === "/panel/users") {
            mount("#usersTemplate");
            await initializeUsers();
            return;
        }
        if (path === "/panel/password_change/") {
            app.innerHTML = "<h1>تغییر رمز عبور</h1>" + form(field("old_password", "رمز فعلی", "password") +
                field("password", "رمز جدید", "password"), "ذخیره", "own-password");
            return;
        }
        if (path === "/panel/password_change/done/") {
            app.innerHTML = "<h1>رمز تغییر کرد</h1>" + link("/panel/", "داشبورد");
            return;
        }
        if (path === "/panel/logout/") {
            app.innerHTML = "<h1>خروج از حساب؟</h1>" + form("", "خروج", "logout");
            return;
        }
        const modalRoute = path.match(/^\/panel\/users\/(\d+)\/(change|delete)\/$/);
        if (path === "/panel/users/add/" || modalRoute) {
            history.replaceState({}, "", "/panel/users/");
            await render();
            if (modalRoute?.[2] === "delete") openDeleteModal([Number(modalRoute[1])]);
            else await openUserModal(modalRoute ? Number(modalRoute[1]) : null);
            return;
        }
        if (path === "/panel/users/add/") {
            app.innerHTML = "<h1>کاربر جدید</h1>" + form(userFields({}, true), "ایجاد", "create");
            return;
        }
        const match = path.match(/^\/panel\/users\/(\d+)\/(change|delete|history|password)\/$/);
        if (!match) { app.innerHTML = "<h1>صفحه پیدا نشد</h1>"; return; }
        const [, id, action] = match;
        app.innerHTML = '<div class="skel skel--line" style="width:160px;height:20px"></div><div class="skel skel--line" style="width:240px;height:36px"></div>';
        if (action === "history") {
            const data = await api("users/" + id + "/history/");
            if (token !== revision) return;
            app.innerHTML = "<h1>تاریخچه کاربر</h1><ul>" + data.entries.map(entry =>
                "<li>" + esc(entry.time + " · " + entry.action) + "</li>").join("") + "</ul>";
            return;
        }
        const {user} = await api("users/" + id + "/");
        if (token !== revision) return;
        if (action === "change") app.innerHTML = "<h1>ویرایش کاربر</h1>" + form(userFields(user, false), "ذخیره", "edit");
        else if (action === "delete") app.innerHTML = "<h1>حذف " + esc(user.username) + "؟</h1>" + form("", "حذف", "delete");
        else app.innerHTML = "<h1>تغییر رمز کاربر</h1>" + form(field("password", "رمز جدید", "password"), "ذخیره", "user-password");
    } catch (error) { if (token === revision) errorView(error); }
}
document.addEventListener("input", event => {
    if (event.target.id === "userSearch") {
        selected.clear();
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => loadUsers(), 250);
    }
});
document.addEventListener("change", event => {
    const target = event.target;
    if (target.matches(".row-check")) {
        const id = Number(target.dataset.id);
        if (target.checked) selected.add(id); else selected.delete(id);
        updateSelection();
    }
    if (target.id === "checkAll") {
        for (const id of visibleIds) {
            if (target.checked) selected.add(id); else selected.delete(id);
        }
        document.querySelectorAll(".row-check").forEach(box => { box.checked = target.checked; });
        updateSelection();
    }
    if (target.matches("[data-contact]")) {
        const kind = contactKind(target.dataset.contact);
        contactFilters[kind] = target.checked ? target.dataset.contact : "";
        document.querySelectorAll("[data-contact]").forEach(box => {
            if (contactKind(box.dataset.contact) === kind) box.checked = box.dataset.contact === contactFilters[kind];
        });
        selected.clear();
        loadUsers();
    }
});
document.addEventListener("click", async event => {
    const target = event.target;
    const download = target.closest("#downloadUsersBtn");
    if (download) {
        openUserExport(download);
        return;
    }
    if (target.closest("#userExportDialog [data-close], #userExportDialog [data-export-cancel]")) {
        document.querySelector("#userExportDialog")?.close();
        return;
    }
    const toggle = target.closest("#toggleFiltersBtn");
    if (toggle) {
        const collapse = document.querySelector("#usersFiltersCollapse");
        if (!collapse) return;
        const open = collapse.classList.toggle("is-open");
        collapse.classList.remove("is-settled");
        collapse.inert = !open;
        if (open) {
            const settle = () => { if (collapse.classList.contains("is-open")) collapse.classList.add("is-settled"); };
            collapse.getAnimations().forEach(animation => animation.finished.then(settle).catch(() => {}));
            if (!collapse.getAnimations().length) settle();
        }
        toggle.classList.toggle("is-active", open);
        toggle.setAttribute("aria-expanded", String(open));
    }
    const trigger = target.closest(".cselect__trigger");
    if (trigger) {
        const select = trigger.closest(".cselect");
        const open = !select.classList.contains("is-open");
        document.querySelectorAll(".cselect.is-open").forEach(item => setFilter(item, item.dataset.value));
        select.classList.toggle("is-open", open);
        trigger.setAttribute("aria-expanded", String(open));
        return;
    }
    const option = target.closest(".cselect__option");
    if (option) {
        setFilter(option.closest(".cselect"), option.dataset.value);
        selected.clear();
        loadUsers();
    } else {
        document.querySelectorAll(".cselect.is-open").forEach(item => setFilter(item, item.dataset.value));
    }
    if (target.closest("#resetFiltersBtn")) {
        document.querySelectorAll(".cselect[data-filter]").forEach(item => setFilter(item, filterDefaults[item.dataset.filter]));
        document.querySelectorAll("[data-contact]").forEach(box => { box.checked = false; });
        contactFilters = {phone:"", email:""};
        selected.clear();
        loadUsers();
    }
    const jump = target.closest("[data-jump-btn]");
    if (jump) jumpPage(jump.closest("[data-jump-wrap]"));
    const page = target.closest("[data-go]");
    if (page && !page.disabled) loadUsers(Number(page.dataset.go), true);
    if (target.closest("#bulkClearBtn")) {
        selected.clear();
        document.querySelectorAll(".row-check").forEach(box => { box.checked = false; });
        updateSelection();
    }
    const bulk = target.closest("#bulkDeleteBtn");
    if (bulk) openDeleteModal([...selected]);
});
document.addEventListener("click", async event => {
    const anchor = event.target.closest("a[data-route]");
    if (anchor && side.contains(anchor) && anchor.getAttribute("aria-current") === "page") {
        event.preventDefault();
        return;
    }
    if (anchor && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.button === 0) {
        event.preventDefault();
        go(anchor.getAttribute("href"));
    }
    if (event.target.closest("[data-logout]")) {
        try {
            await api("session/", "DELETE");
            current = null;
            ++notificationRevision;
            setNotificationUnread(0);
            go("/panel/login/");
        } catch (error) { PanelModals.alert(error.message); }
    }
    if (event.target.closest("#themeBtn")) {
        root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
        OwletUiPreferences.update({theme:root.dataset.theme});
    }
});
document.addEventListener("submit", async event => {
    const element = event.target.closest("form[data-action]");
    if (!element) return;
    event.preventDefault();
    const data = Object.fromEntries(new FormData(element));
    for (const input of element.querySelectorAll('input[type="checkbox"]')) data[input.name] = input.checked;
    const action = element.dataset.action;
    const id = location.pathname.split("/")[3];
    const errorBox = element.querySelector(".error");
    const button = element.querySelector("button");
    button.disabled = true;
    try {
        if (action === "login") {
            current = (await api("session/", "POST", data)).user;
            const next = new URLSearchParams(location.search).get("next");
            refreshNotifications();
            go(next && /^\/panel\/(?:users\/(?:add\/|\d+\/(?:change|delete|history|password)\/)?|password_change\/)?$/.test(next) ? next : "/panel/", true);
        } else if (action === "logout") {
            await api("session/", "DELETE");
            current = null;
            ++notificationRevision;
            setNotificationUnread(0);
            go("/panel/login/");
        } else if (action === "own-password") {
            await api("password/", "POST", data);
            go("/panel/password_change/done/");
        } else {
            if (action === "create") await api("users/", "POST", data);
            if (action === "edit") await api("users/" + id + "/", "PATCH", data);
            if (action === "delete") await api("users/" + id + "/", "DELETE");
            if (action === "user-password") await api("users/" + id + "/password/", "POST", data);
            go("/panel/users/");
        }
    } catch (error) { errorBox.textContent = error.message; toast("ذخیره انجام نشد", "danger", error.message); }
    finally { button.disabled = false; updatePasswordStrength(); }
});
window.addEventListener("popstate", render);
api("session/").then(async data => {
    current = data.user;
    render();
    if (current) refreshNotifications();
}).catch(error => { app.textContent = error.message; });

let modalUser = null;
let modalReturn = null;
let deleteIds = [];
const deleteWaits = new WeakMap();
function startDeleteWait(button) {
    clearDeleteWait(button);
    button.disabled = true;
    button.classList.add("delete-wait");
    const timer = setTimeout(() => {
        button.classList.remove("delete-wait");
        button.disabled = false;
        deleteWaits.delete(button);
    }, 3000);
    deleteWaits.set(button, timer);
}
function clearDeleteWait(button) {
    if (!button) return;
    clearTimeout(deleteWaits.get(button));
    deleteWaits.delete(button);
    button.classList.remove("delete-wait");
}
function showModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return null;
    modalReturn = document.activeElement;
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    modal.querySelectorAll("[data-delete-confirm]").forEach(startDeleteWait);
    return modal;
}
function closeModal(modal) {
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.querySelectorAll("[data-delete-confirm]").forEach(clearDeleteWait);
    modal.querySelectorAll(".cselect.is-open").forEach(select => setFilter(select, select.dataset.value));
    modalReturn?.focus();
    modal.setAttribute("aria-hidden", "true");
}
async function openUserModal(id = null) {
    let user = {};
    if (id !== null) {
        try { user = (await api("users/" + id + "/")).user; }
        catch (error) { PanelModals.alert(error.message); return; }
    }
    const modal = document.getElementById("userModal");
    if (!modal) return;
    modalUser = id;
    const form = modal.querySelector("#userForm");
    form.reset();
    form.querySelectorAll(".input.is-error").forEach(input => clearContactError(input));
    for (const name of ["username", "email", "phone"]) form.elements[name].value = name === "phone" ? formatIranPhone(user[name]) : user[name] || "";
    const fullName = [user.first_name, user.last_name].filter(Boolean).join(" ");
    form.elements.full_name.value = fullName;
    modalOriginalName = fullName;
    form.elements.username.disabled = id !== null;
    modal.querySelector("#usernameHint").hidden = id === null;
    decorateStatuses(modal);
    modal.querySelector("#userModalTitle").textContent = id === null ? "کاربر جدید" : 'ویرایش کاربر "' + user.username + '"';
    modal.querySelector("#userSaveBtn").textContent = id === null ? "ایجاد کاربر" : "ذخیره تغییرات";
    modal.querySelector("#newPasswordField").hidden = false;
    form.elements.password.disabled = false;
    form.elements.password.type = "password";
    updatePasswordStrength();
    setFilter(modal.querySelector('[data-modal-field="role"]'), user.role || "user");
    setFilter(modal.querySelector('[data-modal-field="status"]'), user.verification || "unverified");
    modal.querySelector('[data-modal-field="role"] .cselect__trigger').disabled = !current.is_superuser;
    modal.querySelector("#userFormError").textContent = "";
    showModal("userModal");
    (id === null ? form.elements.username : form.elements.full_name).focus();
}
async function openDeleteModal(ids) {
    deleteIds = ids;
    let username = ids.length === 1 ? visibleUsernames.get(ids[0]) : null;
    if (ids.length === 1 && !username) {
        try { username = (await api("users/" + ids[0] + "/")).user.username; }
        catch (error) { toast("نام کاربری دریافت نشد", "danger", error.message); return; }
        if (location.pathname !== "/panel/users") return;
    }
    const modal = PanelModals.createConfirm({title:username ? 'حذف "' + username + '"' : "حذف کاربران",
        message:username ? 'کاربر "' + username + '" حذف شود؟' :
            ids.length === 1 ? "این کاربر حذف شود؟" : fa(ids.length) + " کاربر حذف شوند؟",
        confirmLabel:"حذف کاربر"});
    if (username) {
        const note = document.createElement("p");
        note.className = "delete-note"; note.textContent = 'سفارشات مربوط به "' + username + '" حذف نخواهد شد.';
        modal.querySelector(".modal-confirm__body").append(note);
    }
    const button = modal.querySelector("[data-confirm]");
    startDeleteWait(button);
    modal.addEventListener("close", () => clearDeleteWait(button), {once:true});
    button.onclick = () => deleteUsers(modal);
}
document.addEventListener("click", event => {
    const target = event.target;
    const modal = target.closest(".modal.is-open");
    if (modal) {
        if (target.closest("#togglePassword, #generatePassword")) {
            handlePasswordAction(target.closest("button"));
            event.stopPropagation();
            return;
        }
        const close = target.closest("[data-close]");
        if (close) { closeModal(modal); event.stopPropagation(); return; }
        const trigger = target.closest(".cselect__trigger");
        if (trigger) {
            const select = trigger.closest(".cselect");
            const open = !select.classList.contains("is-open");
            modal.querySelectorAll(".cselect.is-open").forEach(item => setFilter(item, item.dataset.value));
            select.classList.toggle("is-open", open);
            trigger.setAttribute("aria-expanded", String(open));
            if (open) positionModalMenu(select);
            event.stopPropagation();
            return;
        }
        const option = target.closest(".cselect__option");
        if (option) {
            setFilter(option.closest(".cselect"), option.dataset.value);
            event.stopPropagation();
            return;
        }
        event.stopPropagation();
        return;
    }
    if (location.pathname !== "/panel/users") return;
    const anchor = target.closest("a[data-route]");
    if (!anchor || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    const match = anchor.pathname.match(/^\/panel\/users\/(\d+)\/(change|delete)\/$/);
    if (anchor.pathname === "/panel/users/add/" || match) {
        event.preventDefault();
        event.stopPropagation();
        if (match?.[2] === "delete") openDeleteModal([Number(match[1])]);
        else openUserModal(match ? Number(match[1]) : null);
    }
}, true);
async function deleteUsers(modal) {
    const button = modal.querySelector("[data-confirm]");
    button.disabled = true;
    const failures = [];
    for (const id of deleteIds) {
        try { await api("users/" + id + "/", "DELETE"); }
        catch (error) { failures.push(error.message); }
    }
    button.disabled = false;
    selected.clear();
    await loadUsers(userPage);
    if (failures.length) {
        modal.querySelector(".gallery-error").textContent = failures.join("\n");
        toast("حذف انجام نشد", "danger", [...new Set(failures)].join("\n"));
    }
    else { modal.close(); toast("کاربر حذف شد", "success"); refreshNotifications(); }
}
document.addEventListener("submit", async event => {
    if (event.target.id === "userExportForm") {
        event.preventDefault();
        await submitUserExport(event.target);
        return;
    }
    if (event.target.id !== "userForm") return;
    event.preventDefault();
    event.stopPropagation();
    const modal = document.getElementById("userModal");
    const form = event.target;
    const phone = form.elements.phone;
    const digits = normalizeIranPhone(phone.value);
    const errors = [];
    if ((modalUser === null || form.elements.password.value) && passwordLevel(form.elements.password.value) !== 3)
        errors.push(["رمز عبور", form.elements.password]);
    form.querySelectorAll(".input.is-error").forEach(input => clearContactError(input));
    if (phone.value && !/^09[0-9]{9}$/.test(digits)) {
        showContactError(phone, "فرمت شماره تلفن را درست وارد کنید.");
        errors.push(["شماره تلفن", phone]);
    }
    const email = form.elements.email;
    if (email.value && (!email.validity.valid || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value))) {
        showContactError(email, "فرمت ایمیل صحیح نیست.");
        errors.push(["ایمیل", email]);
    }
    for (const input of [form.elements.username, form.elements.password]) {
        if (!input.disabled && input.required && !input.value.trim())
            errors.push([input === form.elements.username ? "نام کاربری" : "رمز عبور", input]);
    }
    if (errors.length) {
        toast("خطا در اطلاعات وارد شده", "danger", "لطفاً فیلد" + (errors.length > 1 ? "های " : " ") +
            errors.map(([label]) => label).join("، ") + " را اصلاح کنید.");
        errors[0][1].focus();
        return;
    }
    const data = Object.fromEntries(new FormData(event.target));
    data.phone = digits;
    const role = modal.querySelector('[data-modal-field="role"]').dataset.value;
    if (current.is_superuser) {
        data.role = role;
    }
    const fullName = (data.full_name || "").trim();
    delete data.full_name;
    if (modalUser === null || fullName !== modalOriginalName) {
        const [first, ...rest] = fullName.split(/\s+/);
        data.first_name = first || "";
        data.last_name = rest.join(" ");
    }
    data.verification = modal.querySelector('[data-modal-field="status"]').dataset.value;
    const button = modal.querySelector("#userSaveBtn");
    const errorBox = modal.querySelector("#userFormError");
    button.disabled = true;
    errorBox.textContent = "";
    try {
        if (modalUser === null) await api("users/", "POST", data);
        else await api("users/" + modalUser + "/", "PATCH", data);
        closeModal(modal);
        toast("تغییرات با موفقیت ذخیره شد", "success");
        refreshNotifications();
        await loadUsers(userPage);
    } catch (error) {
        const fields = error.fields || {};
        const messages = Object.entries(fields).map(([key, value]) => {
            const message = (Array.isArray(value) ? value : [value]).map(item => item.message || item).join("، ");
            const input = form.elements[key];
            if (input instanceof HTMLInputElement && !input.disabled) showContactError(input, message);
            return message;
        });
        const message = messages.length ? [...new Set(messages)].join("\n") : error.message;
        errorBox.textContent = message;
        toast("ذخیره انجام نشد", "danger", message);
    }
    finally { button.disabled = false; updatePasswordStrength(); }
}, true);

function jumpPage(wrap) {
    const input = wrap.querySelector("input");
    const page = Number(input.value);
    if (Number.isInteger(page) && page >= 1 && page <= Number(input.max) && page !== userPage) loadUsers(page, true);
}
document.addEventListener("keydown", event => {
    if (event.key === "Enter" && event.target.matches(".pager__jump-input")) {
        event.preventDefault();
        jumpPage(event.target.closest("[data-jump-wrap]"));
    }
});


const sidebarToggle = document.querySelector("#sidebar-collapse");
sidebarToggle.checked = OwletUiPreferences.get().sidebarCollapsed;
function saveSidebarPreferences() {
    const width = parseFloat(root.style.getPropertyValue("--sidebar-w"));
    OwletUiPreferences.update({sidebarCollapsed:sidebarToggle.checked,
        sidebarWidth:Number.isFinite(width) ? width : null});
}
const desktopSidebar = window.matchMedia("(min-width:1025px)");
const edgeToggle = document.createElement("div");
edgeToggle.setAttribute("role", "button");
edgeToggle.className = "sidebar-edge-toggle";
edgeToggle.tabIndex = -1;
edgeToggle.dataset.tipManual = "";
edgeToggle.dataset.shortcut = "sidebar";
document.body.append(edgeToggle);
let edgePoint = null;
let edgeTipTimer;
function hideEdgeTip() {
    clearTimeout(edgeTipTimer);
    edgeToggle.classList.remove("is-highlighted");
    if (edgePoint) PanelTooltips.hide();
    edgePoint = null;
}
function updateEdgeLabel() {
    edgeToggle.setAttribute("aria-label", sidebarToggle.checked ? "باز کردن منو" : "بستن منو");
    edgeToggle.dataset.tip = sidebarToggle.checked ? "کلیک برای باز کردن" : "کلیک برای بستن";
    const desktopToggle = document.querySelector("label.desktop-toggle[for='sidebar-collapse']");
    const action = sidebarToggle.checked ? "باز کردن منو" : "بستن منو";
    desktopToggle?.setAttribute("aria-label", action);
    if (desktopToggle) {
        desktopToggle.dataset.tip = action;
        desktopToggle.querySelector("use")?.setAttribute("href", sidebarToggle.checked ? desktopToggle.dataset.iconOpen : desktopToggle.dataset.iconClose);
    }
}
function toggleSidebar() {
    sidebarToggle.checked = !sidebarToggle.checked;
    sidebarToggle.dispatchEvent(new Event("change", {bubbles:true}));
    hideEdgeTip();
}
const edgeWorkspace = document.querySelector(".workspace");
document.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" || !desktopSidebar.matches ||
        document.body.classList.contains("signed-out") || document.body.classList.contains("is-resizing-sidebar")) return;
    const rect = edgeWorkspace.getBoundingClientRect();
    const highlighted = edgeToggle.classList.contains("is-highlighted");
    const tolerance = highlighted ? 24 : 16;
    const nearEdge = Math.abs(event.clientX - rect.right) <= tolerance &&
        event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!nearEdge) { if (highlighted) hideEdgeTip(); return; }
    edgePoint = {x:event.clientX, y:event.clientY};
    if (!highlighted) {
        updateEdgeLabel();
        edgeToggle.classList.add("is-highlighted");
        edgeTipTimer = setTimeout(() => {
            if (edgePoint) PanelTooltips.show(edgeToggle, {point:edgePoint});
        }, 500);
    }
    if (!document.querySelector("#uiTooltip")?.hidden && edgeToggle.hasAttribute("aria-describedby")) PanelTooltips.reposition(edgePoint);
}, {passive:true});
document.documentElement.addEventListener("pointerleave", hideEdgeTip);
edgeToggle.addEventListener("pointercancel", hideEdgeTip);
let edgeDrag = null;
let edgeDragged = false;
const maxSidebarWidth = OwletUiPreferences.maxSidebarWidth;
const minExpandedSidebarWidth = OwletUiPreferences.minSidebarWidth;
const sidebarCollapseThreshold = minExpandedSidebarWidth - 16;
const sidebarCollapseDelay = 350;
let sidebarCollapseTimer;
edgeToggle.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.pointerType === "touch") return;
    edgeDragged = false;
    edgeDrag = {id:event.pointerId, x:event.clientX, width:side.closest("aside").getBoundingClientRect().width};
    edgeToggle.setPointerCapture(event.pointerId);
});
edgeToggle.addEventListener("pointermove", event => {
    if (!edgeDrag || event.pointerId !== edgeDrag.id) return;
    const delta = event.clientX - edgeDrag.x;
    if (!edgeDragged && Math.abs(delta) < 4) return;
    edgeDragged = true;
    hideEdgeTip();
    document.body.classList.add("is-resizing-sidebar");
    const requestedWidth = edgeDrag.width - delta;
    // Keep the rail collapsed until the drag clearly passes the expansion threshold.
    const shouldCollapse = sidebarToggle.checked && requestedWidth < minExpandedSidebarWidth;
    if (!sidebarToggle.checked && requestedWidth <= sidebarCollapseThreshold) {
        if (!sidebarCollapseTimer) {
            sidebarCollapseTimer = setTimeout(() => {
                sidebarCollapseTimer = null;
                if (!edgeDrag) return;
                sidebarToggle.checked = true;
                sidebarToggle.dispatchEvent(new Event("change", {bubbles:true}));
            }, sidebarCollapseDelay);
        }
    } else {
        clearTimeout(sidebarCollapseTimer);
        sidebarCollapseTimer = null;
    }
    if (sidebarToggle.checked !== shouldCollapse) {
        sidebarToggle.checked = shouldCollapse;
        sidebarToggle.dispatchEvent(new Event("change", {bubbles:true}));
    }
    if (!shouldCollapse) {
        const width = Math.max(minExpandedSidebarWidth, Math.min(maxSidebarWidth, requestedWidth));
        root.style.setProperty("--sidebar-w", width + "px");
    }
});
function finishEdgeDrag() {
    if (edgeDrag && edgeDragged) saveSidebarPreferences();
    clearTimeout(sidebarCollapseTimer);
    sidebarCollapseTimer = null;
    edgeDrag = null;
    document.body.classList.remove("is-resizing-sidebar");
}
edgeToggle.addEventListener("pointerup", finishEdgeDrag);
edgeToggle.addEventListener("pointercancel", finishEdgeDrag);
edgeToggle.addEventListener("lostpointercapture", finishEdgeDrag);
edgeToggle.addEventListener("click", () => {
    if (edgeDragged) { edgeDragged = false; return; }
    toggleSidebar();
});
sidebarToggle.addEventListener("change", updateEdgeLabel);
sidebarToggle.addEventListener("change", () => { if (!edgeDrag) saveSidebarPreferences(); });
window.addEventListener("blur", hideEdgeTip);
desktopSidebar.addEventListener("change", hideEdgeTip);
PanelShortcuts.register("sidebar", () => {
    if (!desktopSidebar.matches || document.body.classList.contains("signed-out")) return;
    return toggleSidebar;
});
updateEdgeLabel();
const parents = [...side.querySelectorAll("details")];
const railMode = () => sidebarToggle.checked && window.matchMedia("(min-width: 1025px)").matches;
let sidebarTransitioning = false;
let sidebarTransitionTimer;
const syncParents = () => {
    for (const parent of parents) {
        parent.parentElement.classList.remove("is-safe-open");
        parent.open = !railMode();
    }
};
function finishSidebarTransition() {
    clearTimeout(sidebarTransitionTimer);
    sidebarTransitioning = false;
    document.body.classList.remove("is-sidebar-transitioning");
    syncParents();
}
sidebarToggle.addEventListener("change", () => {
    sidebarTransitioning = true;
    document.body.classList.add("is-sidebar-transitioning");
    clearTimeout(sidebarTransitionTimer);
    sidebarTransitionTimer = setTimeout(finishSidebarTransition,
        matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300);
    syncParents();
});
side.closest("aside").addEventListener("transitionend", event => {
    if (event.target === side.closest("aside") && event.propertyName === "width") finishSidebarTransition();
});
window.addEventListener("resize", syncParents);
syncParents();
for (const parent of parents) {
    parent.querySelector("summary").addEventListener("click", event => {
        event.preventDefault();
        parent.open = true;
        const firstChild = parent.querySelector(":scope > ul > li > a[data-route]:not([aria-disabled='true'])");
        const firstLink = parent.querySelector(":scope > ul > li > a[data-route]");
        if (firstLink && firstLink.getAttribute("aria-current") !== "page") firstChild?.click();
    });
    let timer;
    const reveal = () => {
        if (!railMode() || sidebarTransitioning) return;
        clearTimeout(timer);
        const rect = parent.getBoundingClientRect();
        parent.style.setProperty("--fy", Math.max(8, Math.min(window.innerHeight - 130, rect.top)) + "px");
        parent.open = true;
        parent.parentElement.classList.add("is-safe-open");
    };
    const dismiss = () => {
        if (!railMode()) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
            if (!railMode()) return;
            if (!parent.matches(":hover") && !parent.contains(document.activeElement)) {
                parent.parentElement.classList.remove("is-safe-open");
                parent.open = false;
            }
        }, 200);
    };
    parent.addEventListener("pointerenter", reveal);
    parent.addEventListener("pointerleave", dismiss);
    parent.addEventListener("focusin", reveal);
    parent.addEventListener("focusout", dismiss);
}

const verificationMeta = {
    verified: {key:"verified", label:"تایید شده", icon:"check-circle"},
    pending: {key:"pending", label:"منتظر تایید", icon:"clock-circle"},
    rejected: {key:"rejected", label:"رد شده", icon:"close-circle"},
    unverified: {key:"unverified", label:"تایید نشده", icon:"minus-circle"}
};
let modalOriginalName = "";
function statusSvg(key) {
    return brokenIcon(verificationMeta[key].icon).replace('<svg ', '<svg class="status-glyph" ');
}
function decorateStatuses(scope) {
    scope.querySelectorAll('[data-filter="verification"] .cselect__option, [data-modal-field="status"] .cselect__option').forEach(option => {
        const key = option.dataset.value;
        if (verificationMeta[key] && !option.querySelector(".status-glyph"))
            option.insertAdjacentHTML("afterbegin", statusSvg(key));
    });
}
function displayPhone(phone) {
    return fa(phone.slice(0, 4) + " " + phone.slice(4, 7) + " " + phone.slice(7));
}
function toast(title, type = "info", message = "") {
    const icons = {
        success:'<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
        danger:'<circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/>',
        warning:'<path d="M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4m0 4h.01"/>',
        info:'<circle cx="12" cy="12" r="10"/><path d="M12 11v5M12 8h.01"/>'
    };
    const element = document.createElement("div");
    element.className = "toast toast--" + type;
    element.setAttribute("role", type === "danger" ? "alert" : "status");
    element.innerHTML = '<span class="toast__icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
        (icons[type] || icons.info) + '</svg></span><div class="toast__body"><div class="toast__title">' + esc(title) +
        '</div>' + (message ? '<div class="toast__msg">' + esc(message) + '</div>' : '') +
        '</div><div class="toast__progress"><div class="toast__progress-bar"></div></div>';
    document.querySelector("#toasts").append(element);
    setTimeout(() => {
        element.classList.add("is-leaving");
        setTimeout(() => element.remove(), 280);
    }, 3000);
}
const panelSearch = document.querySelector("#panelSearch");
const searchResults = document.querySelector("#searchResults");
const notificationBtn = document.querySelector("#notificationBtn");
const notificationPanel = document.querySelector("#notificationPanel");
let notificationRevision = 0;
let headerSearchTimer;
let headerSearchRevision = 0;
const searchDialog = document.querySelector("#panelSearchDialog");
const searchButton = document.querySelector("#openPanelSearch");
const sidebarFrame = side.closest("aside");
const sidebarActions = sidebarFrame.querySelector(".sidebar-actions");
const searchRow = sidebarFrame.querySelector(".sidebar-search");
function placePanelSearch() {
    const inline = !desktopSidebar.matches || sidebarToggle.checked ||
        sidebarFrame.getBoundingClientRect().width >= 240;
    sidebarFrame.classList.toggle("is-search-inline", inline);
    if (inline && searchButton.parentElement !== sidebarActions) {
        sidebarActions.prepend(searchButton);
    } else if (!inline && searchButton.parentElement !== searchRow) {
        searchRow.prepend(searchButton);
    }
}
new ResizeObserver(placePanelSearch).observe(sidebarFrame);
sidebarToggle.addEventListener("change", placePanelSearch);
desktopSidebar.addEventListener("change", placePanelSearch);
placePanelSearch();
let commandIndex = 0;
const commandGroups = [
    ["عمومی", [["داشبورد", "/panel/"], ["گالری", "/panel/gallery/"]]],
    ["کاربران", [["کاربران", "/panel/users"], ["لیست کاربران", "/panel/users"], ["دسترسی", "/panel/users/roles/"], ["کاربر جدید", "/panel/users/add/"]]],
    ["سیستم", [["عملیات", "/panel/settings/operations/"]]]
];
const normalizeSearch = value => value.toLocaleLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک");
function selectCommand(index) {
    const links = [...searchResults.querySelectorAll("a")];
    commandIndex = Math.max(0, Math.min(index, links.length - 1));
    links.forEach((item, i) => item.classList.toggle("is-selected", i === commandIndex));
    links[commandIndex]?.scrollIntoView({block:"nearest"});
}
function commandLink(url, name) {
    const route = document.querySelector('#sideNav a[href="' + CSS.escape(url.split("?")[0]) + '"]');
    const child = name !== "کاربران" && (Boolean(route?.closest("details")) || name === "کاربر جدید");
    const parent = name === "کاربران" ? document.querySelector("#usersMenu > summary > svg:first-child") : null;
    const icon = parent || route?.querySelector(":scope > svg");
    const symbol = !child && icon ? '<span class="command-icon" aria-hidden="true">' + icon.outerHTML + '</span>' : "";
    return '<a data-route class="' + (child ? 'command-child' : '') + '" href="' + esc(url) + '">' +
        symbol + '<span>' + esc(name) + '</span></a>';
}
async function searchPanel() {
    const query = normalizeSearch(panelSearch.value.trim());
    const token = ++headerSearchRevision;
    const groups = commandGroups.map(([title, routes]) => {
        const matches = routes.filter(([name]) => normalizeSearch(name).includes(query));
        return matches.length ? '<section><h3>' + title + '</h3>' + matches.map(([name,url]) => commandLink(url,name)).join("") + '</section>' : "";
    }).join("");
    searchResults.innerHTML = groups || (query ? '<p>در حال جستجو…</p>' : "");
    selectCommand(0);
    if (!query) return;
    try {
        const data = await api("users/?search=" + encodeURIComponent(query));
        if (token !== headerSearchRevision || !searchDialog.open) return;
        const users = data.users.slice(0,6);
        if (users.length) searchResults.insertAdjacentHTML("beforeend", '<section><h3>کاربران</h3>' +
            users.map(user => commandLink("/panel/users?search=" + encodeURIComponent(user.username), "@" + user.username)).join("") + '</section>');
    } catch (_) {}
    if (token !== headerSearchRevision || !searchDialog.open) return;
    if (!searchResults.querySelector("a")) searchResults.innerHTML = '<p>نتیجه‌ای پیدا نشد</p>';
    selectCommand(0);
}
function setNotificationUnread(count, latestId) {
    document.querySelector("#notificationDot").hidden = !count;
    notificationBtn.dataset.unread = String(Boolean(count));
    if (latestId != null) notificationBtn.dataset.latestId = String(latestId);
    notificationBtn.dispatchEvent(new CustomEvent("owlet:notification-unread", { bubbles: true, detail: count }));
}
async function refreshNotifications() {
    if (!current) return;
    const revision = ++notificationRevision;
    try {
        const data = await api("notifications/");
        if (revision === notificationRevision && current) setNotificationUnread(data.unread, data.entries[0]?.id ?? 0);
    } catch (_) { /* Keep the last known state during a connection failure. */ }
}
setInterval(() => {
    if (current && !document.hidden) refreshNotifications();
}, 10000);
document.addEventListener("visibilitychange", () => {
    if (current && !document.hidden) refreshNotifications();
});
searchButton.addEventListener("click", () => {
    if (searchDialog.open) return;
    searchDialog.showModal();
    panelSearch.value = "";
    searchPanel();
    panelSearch.focus({preventScroll:true});
});
document.querySelector("#closePanelSearch").addEventListener("click", () => searchDialog.close());
searchDialog.addEventListener("close", () => {
    ++headerSearchRevision;
    clearTimeout(headerSearchTimer);
    if (!searchDialog.open) searchButton.focus({preventScroll:true});
});
searchDialog.addEventListener("click", event => {
    const result = event.target.closest("#searchResults a");
    if (result && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.button === 0) {
        event.preventDefault();
        event.stopPropagation();
        const destination = result.getAttribute("href");
        searchDialog.close();
        go(destination);
    }
});
panelSearch.addEventListener("input", () => {
    ++headerSearchRevision;
    clearTimeout(headerSearchTimer);
    headerSearchTimer = setTimeout(searchPanel, 150);
});
panelSearch.addEventListener("keydown", event => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        selectCommand(commandIndex + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter") {
        event.preventDefault();
        searchResults.querySelectorAll("a")[commandIndex]?.click();
    }
});
const notificationEntries = document.querySelector("#notificationEntries");
document.querySelector("#closeNotifications").addEventListener("click", () => notificationPanel.close());
notificationPanel.addEventListener("close", () => {
    notificationBtn.setAttribute("aria-expanded", "false");
    notificationBtn.focus();
});
notificationBtn.addEventListener("click", async () => {
    if (notificationPanel.open) return;
    notificationPanel.showModal();
    notificationBtn.setAttribute("aria-expanded", "true");
    notificationEntries.textContent = "در حال بارگذاری…";
    try {
        const data = await api("notifications/");
        notificationEntries.innerHTML = data.entries.length ? data.entries.map(entry =>
            '<div class="notification-entry">' + esc(entry.action) + ' · ' + esc(entry.object) +
            '<small>' + esc(new Date(entry.time).toLocaleString("fa-IR")) + '</small></div>').join("") : '<p class="notification-empty">اعلانی وجود ندارد</p>';
        if (data.unread) {
            await api("notifications/", "POST", {});
            ++notificationRevision;
            setNotificationUnread(0);
        }
    } catch (error) { notificationEntries.textContent = error.message; }
});
function normalizeIranPhone(raw) {
    let digits = String(raw || "").replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
        .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\D/g, "");
    if (digits.startsWith("0098")) digits = "0" + digits.slice(4);
    else if (digits.startsWith("98") && digits.length >= 12) digits = "0" + digits.slice(2);
    else if (digits.length === 10 && digits.startsWith("9")) digits = "0" + digits;
    return digits;
}
function formatIranPhone(raw) {
    const d = normalizeIranPhone(raw).slice(0, 11);
    return d.length > 7 ? d.slice(0, 4) + " " + d.slice(4, 7) + " " + d.slice(7)
        : d.length > 4 ? d.slice(0, 4) + " " + d.slice(4) : d;
}
function positionModalMenu(select) {
    const trigger = select.querySelector(".cselect__trigger").getBoundingClientRect();
    const menu = select.querySelector(".cselect__menu");
    menu.style.width = trigger.width + "px";
    menu.style.left = Math.max(8, Math.min(trigger.left, window.innerWidth - trigger.width - 8)) + "px";
    const height = menu.offsetHeight;
    const below = window.innerHeight - trigger.bottom - 8;
    menu.style.top = (below >= height + 5 ? trigger.bottom + 5 : Math.max(8, trigger.top - height - 5)) + "px";
}
document.addEventListener("input", event => {
    if (event.target.id !== "uPhone") return;
    const input = event.target;
    input.setCustomValidity("");
    const raw = input.value;
    const before = normalizeIranPhone(raw.slice(0, input.selectionStart ?? raw.length)).length;
    const formatted = formatIranPhone(raw);
    input.value = formatted;
    let pos = 0, count = 0;
    while (pos < formatted.length && count < before) {
        if (/[0-9]/.test(formatted[pos])) count++;
        pos++;
    }
    input.setSelectionRange(pos, pos);
});
function repositionModalMenus() {
    document.querySelectorAll(".modal.is-open .cselect.is-open").forEach(positionModalMenu);
}
window.addEventListener("resize", repositionModalMenus);
document.addEventListener("scroll", repositionModalMenus, true);

function clearContactError(input) {
    input.classList.remove("is-error");
    input.removeAttribute("aria-invalid");
    const error = document.getElementById(input.id + "Error");
    if (error) { error.textContent = ""; error.classList.remove("is-visible"); }
}
function showContactError(input, message) {
    input.classList.add("is-error");
    input.setAttribute("aria-invalid", "true");
    const error = document.getElementById(input.id + "Error");
    if (error) { error.textContent = message; error.classList.add("is-visible"); }
}
document.addEventListener("input", event => {
    if (event.target.matches("#uUsername, #uPhone, #uEmail, #uPassword")) clearContactError(event.target);
});

PanelShortcuts.register("newUser", () => {
    if (location.pathname !== "/panel/users" || document.querySelector(".modal.is-open, dialog[open]")) return;
    const button = document.querySelector(".new-user-btn");
    if (!button) return;
    return () => button.click();
});

function passwordRules(value) {
    return {
        length: Array.from(value).length >= 16,
        lower: /[a-z]/.test(value),
        upper: /[A-Z]/.test(value),
        digit: /[0-9]/.test(value),
        symbol: /[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/.test(value)
    };
}
function passwordLevel(value) {
    const rules = passwordRules(value);
    const groups = [rules.lower, rules.upper, rules.digit, rules.symbol].filter(Boolean).length;
    if (rules.length && groups === 4) return 3;
    if (Array.from(value).length >= 12 && groups >= 3) return 2;
    return value ? 1 : 0;
}
function updatePasswordStrength() {
    const input = document.querySelector("#uPassword");
    const strength = document.querySelector("#passwordStrength");
    const save = document.querySelector("#userSaveBtn");
    if (!input || !strength || !save) return;
    const level = passwordLevel(input.value);
    strength.dataset.level = level;
    const rules = passwordRules(input.value);
    document.querySelectorAll("#passwordHint [data-rule]").forEach(item => {
        item.dataset.met = String(rules[item.dataset.rule]);
    });
    strength.setAttribute("aria-label", ["قدرت رمز: خالی", "قدرت رمز: ضعیف", "قدرت رمز: متوسط", "قدرت رمز: قوی"][level]);
    save.disabled = !input.disabled && (modalUser === null || Boolean(input.value)) && level !== 3;
    const toggle = document.querySelector("#togglePassword");
    const label = input.type === "password" ? "نمایش رمز" : "پنهان کردن رمز";
    toggle.setAttribute("aria-label", label);
    toggle.setAttribute("aria-pressed", String(input.type !== "password"));
    toggle.dataset.tip = label;
}
function generateStrongPassword() {
    const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%&*+-_";
    const limit = 256 - 256 % alphabet.length;
    let value;
    do {
        value = "";
        while (value.length < 24) {
            const bytes = crypto.getRandomValues(new Uint8Array(32));
            for (const byte of bytes) {
                if (byte < limit && value.length < 24) value += alphabet[byte % alphabet.length];
            }
        }
    } while (passwordLevel(value) !== 3);
    return value;
}
document.addEventListener("input", event => {
    if (event.target.id === "uPassword") updatePasswordStrength();
});
function handlePasswordAction(button) {
    const input = document.querySelector("#uPassword");
    if (button.id === "togglePassword") input.type = input.type === "password" ? "text" : "password";
    else {
        try { input.value = generateStrongPassword(); input.type = "text"; }
        catch (_) { toast("تولید رمز انجام نشد", "danger", "امکان تولید رمز امن در این مرورگر وجود ندارد."); return; }
    }
    updatePasswordStrength();
    input.focus();
}











PanelShortcuts.register("search", () => {
    if (searchDialog.open) return () => searchDialog.close();
    if (document.querySelector("dialog[open], .modal.is-open")) return;
    return () => searchButton.click();
});
PanelShortcuts.register("notifications", () => {
    if (document.querySelector("dialog[open], .modal.is-open")) return;
    return () => notificationBtn.click();
});
