import { checkSession, getCurrentUser, clearUser } from "./auth.js";
import { notify } from "@utils/ui/notification.js";
import { ROUTES } from "@config/routes.js";

const SESSION_CHECK_INTERVAL = 5 * 60 * 1000;
const AUTH_PAGES = [ROUTES.AUTH.LOGIN, ROUTES.AUTH.REGISTER];

export class SessionManager {
  constructor() {
    this.intervalId = null;
    this.validation = null;
    this.generation = {};
    this.redirectTimer = null;
  }

  isAuthPage() {
    return AUTH_PAGES.includes(window.location.pathname);
  }

  validate() {
    if (this.validation) {
      return this.validation;
    }
    const validation = this.validateSession();
    this.validation = validation;
    const release = () => {
      if (this.validation === validation) {
        this.validation = null;
      }
    };
    validation.then(release, release);
    return validation;
  }

  async validateSession() {
    const generation = this.generation;
    const currentUser = getCurrentUser();

    if (!currentUser) {
      return true;
    }

    try {
      const validUser = await checkSession();
      if (this.generation !== generation) {
        return false;
      }

      if (!validUser) {
        this.handleInvalidSession("Your session has expired. Please login again.");
        return false;
      }

      return true;
    } catch (error) {
      if (this.generation !== generation) {
        return false;
      }
      console.error("Session validation error:", error);
      this.handleInvalidSession("Session validation failed. Please login again.");
      return false;
    }
  }

  handleInvalidSession(message) {
    clearUser();

    if (!this.isAuthPage() && this.redirectTimer === null) {
      notify.warning(message);
      this.redirectTimer = setTimeout(() => {
        this.redirectTimer = null;
        window.location.href = ROUTES.AUTH.LOGIN;
      }, 1500);
    }
  }

  startMonitoring() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }

    this.intervalId = setInterval(() => {
      this.validate();
    }, SESSION_CHECK_INTERVAL);
  }

  stopMonitoring() {
    this.generation = {};
    this.validation = null;
    if (this.redirectTimer !== null) {
      clearTimeout(this.redirectTimer);
      this.redirectTimer = null;
    }
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}
