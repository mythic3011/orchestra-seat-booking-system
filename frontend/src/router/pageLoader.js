import { escapeHtml } from "@utils/utils.js";

const LOADING_HTML = `
  <div class="flex items-center justify-center min-h-screen">
    <div class="animate-spin rounded-full h-16 w-16 border-b-4 border-indigo-600"></div>
  </div>
`;

const ERROR_HTML = (message) => `
  <div class="container mx-auto px-4 py-16 text-center">
    <i class="fas fa-exclamation-triangle text-6xl text-red-500 mb-4"></i>
    <h1 class="text-2xl font-bold text-gray-900 mb-2">Error Loading Page</h1>
    <p class="text-gray-600 mb-6">${escapeHtml(message || "An error occurred")}</p>
    <button
      onclick="window.location.reload()"
      class="px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-semibold"
    >
      <i class="fas fa-redo mr-2"></i>Reload Page
    </button>
  </div>
`;

export const createPageLoader = (updateNavigation) => {
  let current = null;
  const cleanup = (state) => {
    if (!state || state.cleaned) { return; }
    state.cleaned = true;
    try {
      state.module.cleanup?.();
    } catch (error) {
      console.error("Page cleanup error:", error);
    }
  };

  return async (PageModule, params = {}, seoUpdate = null) => {
    const previous = current;
    const state = { module: PageModule, cleaned: false };
    current = state;
    cleanup(previous);
    if (current !== state) { return; }
    const $app = $("#app");
    $app.html(LOADING_HTML);

    try {
      seoUpdate?.();
      if (current !== state) { return; }
      const html = await PageModule.render(params);
      if (current !== state) { return; }
      $app.html(html).addClass("page-transition");
      updateNavigation();
      if (current !== state) { return; }
      if (PageModule.afterRender) {
        await PageModule.afterRender(params);
      }
      if (current !== state) { return; }
      window.scrollTo({ top: 0, behavior: "smooth" });
      document.title = PageModule.title || "Western Orchestral Music Performance";
    } catch (error) {
      if (current !== state) { return; }
      console.error("Page load error:", error);
      cleanup(state);
      if (current !== state) { return; }
      $app.html(ERROR_HTML(error?.message));
      updateNavigation();
    }
  };
};
