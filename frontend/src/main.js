
import "core-js/stable";
import "regenerator-runtime/runtime";
import $ from "jquery";
import page from "page";

import "@/assets/fa-fontawesome-fixed.css";
import "@/assets/fa-solid-fixed.css";
import "@/assets/fa-brands-fixed.css";

import { setupRouter, updateNavigation } from "@/router/index.js";
import { initModalCloseHandlers } from "@components/index.js";
import { initSPALinks } from "@utils/core/navigation.js";
import { healthCheck } from "@utils/healthCheck.js";
import { initializeScrollbars } from "@utils/ui/scrollbar.js";
import { SessionManager } from "@utils/core/SessionManager.js";

window.$ = window.jQuery = $;


class App {
  constructor() {
    this.sessionManager = new SessionManager();
  }

  async initializeAuth() {
    return await this.sessionManager.validate();
  }

  initializeUI() {
    updateNavigation();
    initSPALinks();
    initModalCloseHandlers();
    initializeScrollbars();
  }

  initializeDevelopmentTools() {
    if (import.meta.env.MODE === "development") {
      healthCheck.startMonitoring();
    }
  }

  initializeRouter() {
    setupRouter();
    page.start();
  }

  async start() {
    await this.initializeAuth();
    this.initializeUI();
    this.initializeDevelopmentTools();
    this.sessionManager.startMonitoring();
    this.initializeRouter();
  }
}

$(async function () {
  const app = new App();
  await app.start();
});
