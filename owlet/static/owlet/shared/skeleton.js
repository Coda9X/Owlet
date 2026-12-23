/* Shared, decorative loading placeholders. */
window.OwletSkeleton = (() => {
    function size(value) {
        return typeof value === "number" ? Math.max(0, value) + "px" : value;
    }
    function create(options = {}) {
        const {shape = "rectangle", width, height, radius, className = ""} = options;
        const element = document.createElement("span");
        const shapes = ["rectangle", "square", "circle", "line", "title", "avatar", "thumb"];
        element.className = "skel skel--shape-" + (shapes.includes(shape) ? shape : "rectangle");
        if (className) element.classList.add(...className.split(/\s+/).filter(Boolean));
        element.setAttribute("aria-hidden", "true");
        if (width != null) element.style.width = size(width);
        if (height != null) element.style.height = size(height);
        if (radius != null) element.style.borderRadius = size(radius);
        return element;
    }
    function box(options = {}) {
        const element = document.createElement("div");
        element.className = "skel-box";
        element.setAttribute("aria-hidden", "true");
        if (options.className) element.classList.add(...options.className.split(/\s+/).filter(Boolean));
        for (const [key, property] of [["width","width"], ["height","height"], ["gap","gap"], ["padding","padding"]]) {
            if (options[key] != null) element.style[property] = size(options[key]);
        }
        if (options.direction === "row") element.classList.add("skel-box--row");
        for (const child of options.children || []) {
            element.append(child instanceof Element ? child : child.children ? box(child) : create(child));
        }
        return element;
    }
    function render(target, options) {
        const element = options.children ? box(options) : create(options);
        target.replaceChildren(element);
        return element;
    }
    return {create, box, render};
})();
