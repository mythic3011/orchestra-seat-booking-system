import $ from "jquery";
import page from "page";
import { ROUTES } from "@config/routes.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml } from "@utils/utils.js";
import { beginBookingRender } from "./lifecycle.js";

const errors = new WeakMap();

export function clearBookingError(owner) {
  const state = errors.get(owner);
  if (!state) {return;}
  errors.delete(owner);
  if (state.timer !== null) {clearTimeout(state.timer);}
}

export function showBookingError(owner, message, redirectSeconds) {
  if (!Number.isFinite(redirectSeconds) || !Number.isFinite(redirectSeconds * 1000) || redirectSeconds < 0) {
    throw new RangeError("Redirect delay must be a finite, non-negative number");
  }
  clearBookingError(owner);
  const task = beginBookingRender(owner);
  if (!task.isCurrent()) {return;}
  owner.cleanupBookingInteractions();

  $(task.root).html(`
      <div class="max-w-2xl mx-auto text-center py-20">
        <div class="bg-red-50 border-2 border-red-200 rounded-lg p-8 mb-6">
          <div class="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <i class="fas fa-exclamation-triangle text-4xl text-red-500"></i>
          </div>
          <h2 class="text-2xl font-bold text-gray-900 mb-3">Booking Error</h2>
          <p class="text-gray-700 text-lg mb-4">${escapeHtml(message)}</p>

          <div class="bg-white border border-red-200 rounded-lg p-4 mb-4">
            <p class="text-sm text-gray-600 mb-2">
              <i class="fas fa-info-circle text-blue-500 mr-1"></i>
              You will be redirected to the performances page in <span id="countdown" class="font-bold text-red-600">${redirectSeconds}</span> seconds
            </p>
            <div class="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
              <div id="progressBar" class="bg-red-500 h-2 transition-all duration-1000" style="width: 100%"></div>
            </div>
          </div>

          <div class="flex gap-3 justify-center">
            <a href="${ROUTES.PUBLIC.PERFORMANCES}" data-link class="inline-flex items-center gap-2 px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-semibold shadow-md hover:shadow-lg">
              <i class="fas fa-music"></i>
              <span>Browse Performances</span>
            </a>
            <a href="${ROUTES.HOME}" data-link class="inline-flex items-center gap-2 px-6 py-3 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors font-semibold shadow-md hover:shadow-lg">
              <i class="fas fa-home"></i>
              <span>Go Home</span>
            </a>
          </div>
        </div>

        <div class="text-left bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h3 class="font-semibold text-blue-900 mb-2 flex items-center">
            <i class="fas fa-lightbulb text-yellow-500 mr-2"></i>
            How to Book Tickets
          </h3>
          <ol class="text-sm text-blue-800 space-y-1 list-decimal list-inside">
            <li>Browse available performances</li>
            <li>Select a performance you'd like to attend</li>
            <li>Choose your preferred showtime</li>
            <li>Click "Book Now" to start your booking</li>
          </ol>
        </div>
      </div>
  `);

  const content = task.root.firstElementChild;
  const $content = $(content);
  const state = { timer: null };
  errors.set(owner, state);
  const duration = redirectSeconds * 1000;
  const deadline = performance.now() + duration;
  const update = () => {
    state.timer = null;
    if (errors.get(owner) !== state) {return;}
    if (!task.isCurrent() || content.parentNode !== task.root) {
      clearBookingError(owner);
      return;
    }
    const remaining = Math.max(0, deadline - performance.now());
    $content.find("#countdown").text(Math.ceil(remaining / 1000));
    $content.find("#progressBar").css("width", `${duration === 0 ? 0 : remaining / duration * 100}%`);
    if (remaining === 0) {
      clearBookingError(owner);
      page(ROUTES.PUBLIC.PERFORMANCES);
      return;
    }
    state.timer = setTimeout(update, Math.min(1000, remaining));
  };
  notify.error(message);
  update();
}
