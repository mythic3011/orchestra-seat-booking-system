import page from "page";
import $ from "jquery";

const SPA_LINK_NAMESPACE = ".spaLinks";

export function navigate(path) {
  page(path);
}

export function initSPALinks() {
  $(document).off(SPA_LINK_NAMESPACE);
  $(document).on(`click${SPA_LINK_NAMESPACE}`, "a[data-link]", function (e) {
    e.preventDefault();
    const href = $(this).attr("href");
    if (href && href !== "#") {
      navigate(href);
    }
  });
}

export function getCurrentPath() {
  return window.location.pathname;
}

export function goBack() {
  window.history.back();
}

export function redirect(path) {
  page.redirect(path);
}
