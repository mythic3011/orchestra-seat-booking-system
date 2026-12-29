

import { createLoadingState } from "@components/LoadingState.js";
import { PerformanceCard } from "@components/booking/PerformanceCard.js";
import { performanceService } from "@services/performanceService.js";

const FEATURED_PERFORMANCE_LIMIT = 6;

export default {
  title: "Home | Western Orchestral Music Performance",

  async render() {
    return `
      <main class="min-h-screen">
        <section class="relative bg-gradient-to-r from-indigo-600 to-purple-600 text-white py-24 overflow-hidden">
          <div class="absolute inset-0 opacity-10">
            <div class="absolute top-20 left-10 text-9xl">
              <i class="fas fa-music"></i>
            </div>
            <div class="absolute bottom-20 right-10 text-9xl">
              <i class="fas fa-guitar"></i>
            </div>
          </div>
          <div class="container mx-auto px-4 text-center relative">
            <h1 class="text-6xl font-bold mb-4 animate-fade-in">
              <i class="fas fa-music text-white mr-4"></i>
              Welcome to WOM
            </h1>
            <p class="text-2xl mb-8 text-indigo-100">Experience World-Class Orchestral Performances</p>
            <div class="flex flex-col sm:flex-row gap-4 justify-center items-center">
              <a href="/performances" data-link class="inline-flex items-center gap-2 px-8 py-4 bg-white text-indigo-600 rounded-lg font-semibold hover:bg-gray-100 hover:shadow-2xl transition-all transform hover:scale-105">
                <i class="fas fa-calendar-alt text-indigo-600"></i>
                Browse Performances
              </a>
              <a href="/register" data-link class="inline-flex items-center gap-2 px-8 py-4 bg-transparent border-2 border-white text-white rounded-lg font-semibold hover:bg-white hover:text-indigo-600 transition-all">
                <i class="fas fa-user-plus text-white"></i>
                Join Now
              </a>
            </div>
          </div>
        </section>

        <section class="container mx-auto px-4 py-16">
          <div class="text-center mb-12">
            <h2 class="text-4xl font-bold text-gray-900 mb-4">
              <i class="fas fa-star text-yellow-500 mr-2"></i>
              Featured Performances
            </h2>
            <p class="text-xl text-gray-600">Don't miss these upcoming shows</p>
          </div>
          <div id="featuredPerformances" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"></div>
          <div class="text-center mt-12">
            <a href="/performances" data-link class="inline-flex items-center gap-2 px-8 py-3 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 transition-all">
              View All Performances
              <i class="fas fa-arrow-right text-white"></i>
            </a>
          </div>
        </section>
      </main>
    `;
  },

  afterRender() {
    return this.loadFeaturedPerformances();
  },

  async loadFeaturedPerformances() {
    this.cleanup();
    const target = document.getElementById("featuredPerformances");
    if (!target) { return; }
    const state = {};
    this._featuredLoad = state;
    const isCurrent = () => this._featuredLoad === state && target.isConnected &&
      document.getElementById("featuredPerformances") === target;
    const $target = $(target);
    $target.html(`
      <div class="col-span-3">
        ${createLoadingState({ message: "Loading performances..." })}
      </div>
    `);

    try {
      const performances = await performanceService.getAll();
      if (!isCurrent()) { return; }
      const featured = [];
      for (const performance of performances) {
        if (performance.ticketingInfo?.status !== "sold_out") {
          featured.push(performance);
          if (featured.length === FEATURED_PERFORMANCE_LIMIT) { break; }
        }
      }

      if (featured.length === 0) {
        $target.html(`
          <div class="col-span-3 text-center py-12">
            <i class="fas fa-music text-6xl text-gray-300 mb-4"></i>
            <p class="text-xl text-gray-600">No performances available at the moment</p>
            <p class="text-gray-500 mt-2">Check back soon for upcoming shows</p>
          </div>
        `);
        return;
      }

      const cardsHTML = featured
        .map((perf) => PerformanceCard.renderGridCard(perf))
        .join("");
      $target.html(cardsHTML);

      this._featuredCards = $target.find("[data-performance-id]");
      this._featuredCards.on("click.homeFeatured", function (e) {
        if (!$(e.target).closest("a").length) {
          const id = $(this).data("performance-id");
          window.location.href = `/performances/${id}`;
        }
      });
    } catch (error) {
      if (!isCurrent()) { return; }
      console.error("Failed to load featured performances:", error);
      $target.html(`
        <div class="col-span-3 text-center py-12">
          <i class="fas fa-exclamation-circle text-6xl text-red-300 mb-4"></i>
          <p class="text-xl text-gray-600">Failed to load performances</p>
          <p class="text-gray-500 mt-2">Please try again later</p>
        </div>
      `);
    }
  },

  cleanup() {
    this._featuredLoad = null;
    this._featuredCards?.off(".homeFeatured");
    this._featuredCards = null;
  },
};
