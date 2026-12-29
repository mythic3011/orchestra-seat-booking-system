import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

const pass = (_req, _res, next) => next();
const save = jest.fn((req, res) => res.json(req.body));
await jest.unstable_mockModule("#middleware/auth.js", () => ({
  isAuthenticated: pass, isAdmin: pass, optionalAuth: pass,
}));
await jest.unstable_mockModule("#config/multer.js", () => ({ uploadSingle: pass }));
await jest.unstable_mockModule("#middleware/rateLimiter.js", () => ({ uploadLimiter: pass }));
await jest.unstable_mockModule("#controllers/performanceController.js", () => ({
  createPerformance: save,
  updatePerformance: save,
  uploadPerformanceImage: pass,
  autocompletePerformances: pass,
  filterPerformances: pass,
  getAllPerformances: pass,
  getPerformanceById: pass,
  deletePerformance: pass,
  getPerformanceAvailability: pass,
  getPerformanceSeatMap: pass,
  getBookedSeats: pass,
  batchUpdateSeats: pass,
  rebuildPerformanceSeatMap: pass,
}));

const { default: router } = await import("../performances.js");
const app = express();
app.use(express.json());
app.use("/performances", router);

describe.each([
  ["create", () => request(app).post("/performances")],
  ["update", () => request(app).put("/performances/1")],
])("performance %s", (_name, endpoint) => {
  const performance = { title: "Evening concert", composer: "Bach", venueId: 1 };

  beforeEach(() => save.mockClear());

  it.each([
    ["pricingSections", { pricingSections: {} }],
    ["pricingSections[0]", { pricingSections: [null] }],
    ["priceTiers[0]", { priceTiers: [null] }],
    ["priceTiers[0].seatRefs[0]", { priceTiers: [{ seatRefs: [1] }] }],
    ["pricingZones[0]", { pricingZones: [[]] }],
    ["showtimes[0]", { showtimes: [null] }],
    ["showtimes[0].pricing", { showtimes: [{ pricing: [] }] }],
    ["showtimes[0].pricing.sections", { showtimes: [{ pricing: { sections: {} } }] }],
    ["showtimes[0].pricing.sections[0]", { showtimes: [{ pricing: { sections: [null] } }] }],
  ])("rejects an invalid %s before the write", async (field, data) => {
    const result = await endpoint().send({ ...performance, ...data }).expect(400);
    expect(result.body.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ field }),
    ]));
    expect(save).not.toHaveBeenCalled();
  });

  it("accepts existing price formats and optional showtime pricing", async () => {
    const data = {
      ...performance,
      pricingSections: [{ sectionName: "Stalls", price: "50.00" }],
      priceTiers: [{ name: "Standard", basePrice: "60.00", seatRefs: ["stalls-a1"] }],
      pricingZones: [{ tier: "standard", sections: ["Stalls"] }],
      showtimes: [
        { pricing: { sections: [{ sectionName: "Stalls", basePrice: 70 }] } },
        { pricing: { sections: null } },
        { pricing: null },
        {},
      ],
    };
    const response = await endpoint().send(data).expect(200);
    expect(response.body).toEqual(data);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
