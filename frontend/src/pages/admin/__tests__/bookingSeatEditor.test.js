import { afterEach, expect, it, vi } from "vitest";

const { getById, getAvailability, getWorkflows, drawMap } = vi.hoisted(() => ({
  getById: vi.fn(), getAvailability: vi.fn(), getWorkflows: vi.fn(), drawMap: vi.fn(),
}));
vi.mock("@services/index.js", () => ({
  performanceService: { getById, getAvailability }, bookingAPI: { getWorkflows }, handleApiError: vi.fn(),
}));
vi.mock("@components/booking/SeatMap.js", () => ({ SeatMap: { generateFromLayout: drawMap } }));
vi.mock("@utils/booking/seatTooltip.js", () => ({ attachSeatTooltipListeners: vi.fn() }));
import { bookingDetailMethods } from "../bookings/details.js";

afterEach(() => { document.body.replaceChildren(); vi.clearAllMocks(); });

it.each([false, true])("preserves owned occupied seats unless excluded by review (%s)", async (excluded) => {
  document.body.innerHTML = `<input id="edit-customer-search"><input id="edit-customer">
    <button id="select-seats-btn"></button><div id="edit-seat-map" hidden></div>
    <input id="edit-seats"><p id="edit-seat-error"></p>`;
  getById.mockResolvedValue({ venue: { layout: { sections: [] } }, seatMap: {
    indexMap: { "hall-a1": {}, "hall-a2": {}, "hall-a3": { unavailable: true } },
  } });
  getAvailability.mockResolvedValue({ availability: { occupiedSeatIds: [" HALL-A1 ", "hall-a2"] } });
  getWorkflows.mockResolvedValue({ data: { seatReviews: excluded
    ? [{ seatId: "Hall-A1", excludedFromOccupancy: true, resolvedAt: null }] : [] } });
  drawMap.mockReturnValue("<svg></svg>");
  const owner = { users: [], readEditSeats: () => [" HALL-A1 "] };
  bookingDetailMethods.setupEditBookingHandlers.call(owner, { id: 1, performanceId: 2, showtimeId: "a" });
  document.getElementById("select-seats-btn").click();
  await vi.waitFor(() => expect(drawMap).toHaveBeenCalledOnce());
  const [, details, selected] = drawMap.mock.calls[0];
  expect(selected).toEqual(excluded ? [] : ["hall-a1"]);
  expect(details["hall-a1"]).toEqual(excluded ? { status: "booked" } : undefined);
  expect(details["hall-a2"]).toEqual({ status: "booked" });
  expect(details["hall-a3"]).toEqual({ status: "blocked" });
});
