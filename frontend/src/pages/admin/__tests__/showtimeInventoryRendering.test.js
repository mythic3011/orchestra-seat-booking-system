import { expect, it } from "vitest";
import { renderChromeMethods } from "../performanceDetails/renderChrome.js";
import { showtimeBookingMethods } from "../performanceDetails/showtimeBookings.js";

const makePage = (loaded) => ({
  ...renderChromeMethods, ...showtimeBookingMethods,
  _bookingsLoaded: loaded,
  _currentPerformance: {
    totalSeats: 12, capacityPerShowtime: 6,
    seatMap: { total: 6, indexMap: { "hall-a3": { unavailable: true } }, blockedSeats: { "": ["hall-a4"] } },
  },
  _currentShowtimes: [
    { id: 0, totalSeats: 6, bookedSeats: 1, availableSeats: 3 },
    { id: "b", totalSeats: 6, bookedSeats: 0, availableSeats: 4 },
  ],
  _bookingsData: [{ status: "pending", showtimeId: null, seats: ["hall-a1"] }],
});
const cards = (page) => {
  const container = document.createElement("div");
  container.innerHTML = page.renderShowtimesList();
  return [...container.querySelectorAll(".showtime-item")].map((item) => ({
    id: item.dataset.showtimeId,
    values: [...item.querySelector(".grid.grid-cols-2").children].map((card) => card.querySelector(".font-bold").textContent),
  }));
};

it("shows each hall capacity and the server counts before booking details load", () => {
  expect(cards(makePage(false))).toEqual([
    { id: "0", values: ["6", "3", "1", "50%"] },
    { id: "b", values: ["6", "4", "0", "33%"] },
  ]);
});

it("keeps legacy and blocked claims consistent after details load and on refresh", () => {
  const page = makePage(true);
  expect(cards(page).map((card) => card.values)).toEqual([["6", "3", "1", "50%"], ["6", "3", "1", "50%"]]);
  document.body.innerHTML = page.renderShowtimesList();
  page.updateShowtimeStats();
  expect([...document.querySelectorAll(".showtime-item")].map((item) => item.querySelector(".text-green-700").textContent)).toEqual(["3", "3"]);
  document.body.innerHTML = "";
});

it("counts an occupancy claim that has no booking row", () => {
  const page = makePage(true);
  page._occupiedByShowtime = new Map([["0", [" HALL-A2 "]], ["b", ["hall-a2"]]]);
  expect(cards(page).map((card) => card.values)).toEqual([["6", "2", "2", "67%"], ["6", "2", "2", "67%"]]);
});

it("keeps server counts when a loaded showtime has no occupancy list", () => {
  const page = makePage(true);
  page._occupiedByShowtime = new Map([["0", []]]);
  expect(cards(page).map((card) => card.values)).toEqual([["6", "3", "1", "50%"], ["6", "4", "0", "33%"]]);
});
