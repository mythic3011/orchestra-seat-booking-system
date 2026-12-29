import { afterEach, expect, test, vi } from "vitest";
import { bookingInteractionMethods } from "../../../pages/user/booking/interaction.js";

function fixture(seats) {
  document.body.innerHTML = `<div id="bookingContent"><div id="seatMap"><svg>${seats}</svg></div><p class="text-2xl font-bold text-indigo-600"></p><p class="min-h-[20px]"></p><button id="continueToTickets"></button></div>`;
}

function seat(fullId, shortId, status = "available") {
  return `<g class="interactive-seat" ${fullId ? `data-full-id="${fullId}"` : ""} data-seat-id="${shortId}" data-status="${status}"><rect fill="blue" stroke="blue" data-original-color="blue" /></g>`;
}

function owner(selectedSeats, bookingStep = 1) {
  return {
    ...bookingInteractionMethods, selectedSeats, bookingStep,
    updateProgressSteps: vi.fn(), updateBookingSummary: vi.fn(),
  };
}

afterEach(() => { document.body.innerHTML = ""; });

test("selection updates index selected IDs once rather than scanning for every DOM seat", () => {
  fixture(Array.from({ length: 8 }, (_, i) => seat(`main-a${i + 1}`, `A${i + 1}`)).join(""));
  const size = 1000;
  let reads = 0;
  const selected = new Proxy(Array.from({ length: size }, (_, i) => `missing-${i}`), {
    get(target, key, receiver) {
      if (/^\d+$/.test(String(key))) { reads++; }
      return Reflect.get(target, key, receiver);
    },
  });
  owner(selected).updateSeatSelection();
  // Includes label rendering as well as membership indexing.
  expect(reads).toBeLessThanOrEqual(size * 3);
  expect(document.querySelector(".text-2xl").textContent).toBe("1000");
});

test("selection preserves full-ID precedence, short-ID fallback, duplicates and source input", () => {
  fixture(seat("main-a1", "A1") + seat("main-a2", "A2") + seat(null, "B1"));
  const selected = Object.freeze(["main-a1", "A2", "B1", "B1"]);
  const page = owner(selected);
  page.updateSeatSelection();
  expect([...document.querySelectorAll("g")].map(el => el.dataset.status)).toEqual(["selected", "available", "selected"]);
  expect([...document.querySelectorAll("rect")].map(el => el.getAttribute("stroke-width"))).toEqual(["2", "1", "2"]);
  expect(document.querySelector(".min-h-\\[20px\\]").textContent).toBe("A1, A2, B1, B1");
  expect(document.querySelector("button").disabled).toBe(false);
  expect(selected).toEqual(["main-a1", "A2", "B1", "B1"]);
  expect(page.updateProgressSteps).toHaveBeenCalledOnce();
  expect(page.updateBookingSummary).toHaveBeenCalledOnce();
});

test("selection updates preserve occupied seat status and appearance", () => {
  fixture(seat("main-a1", "A1", "occupied"));
  const element = document.querySelector("g");
  element.style.pointerEvents = "none";
  owner(["main-a1"]).updateSeatSelection();
  expect(element.dataset.status).toBe("occupied");
  expect(element.querySelector("rect").getAttribute("fill")).toBe("blue");
  expect(element.style.pointerEvents).toBe("none");
});

test("later steps disable selection and an empty selection clears the display", () => {
  fixture(seat("main-a1", "A1", "selected"));
  owner([], 2).updateSeatSelection();
  const element = document.querySelector("g");
  expect(element.dataset.status).toBe("available");
  expect(element.style.pointerEvents).toBe("none");
  expect(element.style.cursor).toBe("not-allowed");
  expect(element.querySelector("rect").getAttribute("fill")).toBe("blue");
  expect(document.querySelector("button").disabled).toBe(true);
  expect(document.querySelector(".min-h-\\[20px\\]").textContent).toBe("Click on available seats to select");
});
