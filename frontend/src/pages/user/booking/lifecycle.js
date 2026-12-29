const pages = new WeakMap();
const renders = new WeakMap();

export function invalidateBookingPage(owner) {
  pages.delete(owner);
  renders.delete(owner);
}

export function captureBookingPage(owner) {
  if (!pages.has(owner)) {
    pages.set(owner, { root: document.getElementById("bookingContent") });
  }
  const page = pages.get(owner);
  return {
    root: page.root,
    isCurrent: () => pages.get(owner) === page && page.root?.isConnected &&
      document.getElementById("bookingContent") === page.root,
  };
}

export function beginBookingRender(owner) {
  const page = captureBookingPage(owner);
  const task = {};
  const performance = owner.performanceData;
  const showtime = owner.selectedShowtimeId;
  const step = owner.bookingStep;
  renders.set(owner, task);
  return {
    root: page.root,
    isCurrent: () => page.isCurrent() && renders.get(owner) === task &&
      owner.performanceData === performance && owner.selectedShowtimeId === showtime && owner.bookingStep === step,
  };
}
