

import page from "page";
import { createPageLoader } from "./pageLoader.js";

import {
  HomePage,
  PerformancesListPage,
  PerformanceDetailPage,
  NotFoundPage,
  Admin,
  User,
  Auth,
} from "@/pages/index.js";
import { renderNavbar, initNavbar, renderFooter, initFooter } from "@components/index.js";
import { ROUTES } from "@config/routes.js";
import { storage } from "@services/storageService.js";
import { SEO } from "@utils/seo.js";
import { notify } from "@utils/ui/notification.js";

function checkAuth(ctx, next) {
  const user = storage.getUser();
  if (!user) {
    notify.warning("Please login to continue");
    page.redirect(ROUTES.AUTH.LOGIN);
    return;
  }
  ctx.user = user;
  next();
}

function checkAdminAuth(ctx, next) {
  const user = storage.getUser();
  if (!user || user.role !== "admin") {
    notify.error("Access denied. Admin privileges required.");
    page.redirect(ROUTES.AUTH.LOGIN);
    return;
  }
  ctx.user = user;
  next();
}



export function updateNavigation() {
  $("#navbar").html(renderNavbar());
  initNavbar();
  $("#footer").html(renderFooter());
  initFooter();
}

const loadPage = createPageLoader(updateNavigation);

export function setupRouter() {
  page(ROUTES.HOME, () => loadPage(HomePage, {}, () => SEO.setHomePage()));

  page(ROUTES.PUBLIC.PERFORMANCES, () =>
    loadPage(PerformancesListPage, {}, () => SEO.setPerformancesPage())
  );

  page(ROUTES.PUBLIC.PERFORMANCE_DETAIL, (ctx) =>
    loadPage(PerformanceDetailPage, { id: ctx.params.id })
  );

  page(ROUTES.AUTH.LOGIN, () => loadPage(Auth.LoginPage));
  page(ROUTES.AUTH.REGISTER, () => loadPage(Auth.RegisterPage));

  page(ROUTES.USER.DASHBOARD, checkAuth, () =>
    loadPage(User.DashboardPage, {}, () => SEO.setUserDashboard())
  );

  page(ROUTES.USER.BOOKINGS, checkAuth, () => loadPage(User.BookingsPage));

  page(ROUTES.USER.BOOKING, (ctx) => {
    const urlParams = new URLSearchParams(ctx.querystring);
    loadPage(User.BookingPage, {
      performance: urlParams.get("performance") || urlParams.get("p"),
      showtime: urlParams.get("showtime"),
    });
  });

  page(ROUTES.USER.BOOKING_DETAIL, (ctx) =>
    loadPage(User.BookingPage, { id: ctx.params.id })
  );

  page(ROUTES.USER.PROFILE, checkAuth, () => loadPage(User.ProfilePage));

  page(ROUTES.USER.CONFIRMATION, checkAuth, () =>
    loadPage(User.ConfirmationPage)
  );

  page(ROUTES.ADMIN.DASHBOARD, checkAdminAuth, () =>
    loadPage(Admin.DashboardPage, {}, () => SEO.setAdminDashboard())
  );

  page(ROUTES.ADMIN.PERFORMANCES, checkAdminAuth, () =>
    loadPage(Admin.PerformancesPage)
  );

  page(ROUTES.ADMIN.PERFORMANCE_DETAILS, checkAdminAuth, (ctx) =>
    loadPage(Admin.PerformanceDetailsPage, { id: ctx.params.id })
  );

  page("/admin/venues", checkAdminAuth, () => loadPage(Admin.VenuesPage));
  page("/admin/venues/form", checkAdminAuth, () => loadPage(Admin.VenueFormPage));

  page(ROUTES.ADMIN.BOOKINGS, checkAdminAuth, () =>
    loadPage(Admin.BookingsPage)
  );

  page(ROUTES.ADMIN.USERS, checkAdminAuth, () => loadPage(Admin.UsersPage));

  page(ROUTES.ADMIN.SEAT_MANAGEMENT, checkAdminAuth, () =>
    loadPage(Admin.SeatsManagementPage)
  );

  page(ROUTES.ADMIN.SETTINGS, checkAdminAuth, () =>
    loadPage(Admin.SettingsPage)
  );

  page("*", () => loadPage(NotFoundPage));
}
