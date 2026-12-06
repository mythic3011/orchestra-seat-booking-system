import { jest } from "@jest/globals";

const model = () => ({ count: jest.fn(), bulkCreate: jest.fn(), findAll: jest.fn() });
const models = { User: model(), Performance: model(), Venue: model(), TicketType: model(), Booking: model() };
const generateBookings = jest.fn();
const calculatePerformanceAvailability = jest.fn();
await jest.unstable_mockModule("#models/index.js", () => models);
const database = { sync: jest.fn(), query: jest.fn() };
await jest.unstable_mockModule("#config/database.js", () => ({ default: database }));
await jest.unstable_mockModule("#config/environment.js", () => ({ default: { env: "test", autoSetup: { logging: "normal" } } }));
await jest.unstable_mockModule("#config/logger.js", () => ({ default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
await jest.unstable_mockModule("#config/mockDataConfig.js", () => ({ getMockDataConfig: () => ({
  mode: "test", seed: 1, venueConditions: {}, volumes: { bookings: 1 }, bookingPatterns: {},
}) }));
await jest.unstable_mockModule("../data/users.js", () => ({ generateUsers: async () => [] }));
await jest.unstable_mockModule("../data/bookings.js", () => ({ generateBookings,
  calculatePerformanceAvailability,
}));
const { seedMockData, syncDatabaseSchema } = await import("../autoSetup.js");

beforeEach(() => {
  jest.clearAllMocks();
  database.sync.mockResolvedValue();
  database.query.mockResolvedValue();
  calculatePerformanceAvailability.mockReturnValue([]);
  for (const item of Object.values(models)) {
    item.count.mockResolvedValue(0);
    item.findAll.mockResolvedValue([]);
    item.bulkCreate.mockResolvedValue([]);
  }
});

it("finishes schema initialization only after all required views are created", async () => {
  await expect(syncDatabaseSchema()).resolves.toBe(true);
  expect(database.sync).toHaveBeenCalledWith({ alter: false });
  expect(database.query).toHaveBeenCalledTimes(5);
});

it("propagates a view creation failure and stops the remaining statements", async () => {
  const failure = new Error("view creation denied");
  database.query.mockRejectedValueOnce(failure);
  await expect(syncDatabaseSchema()).rejects.toBe(failure);
  expect(database.query).toHaveBeenCalledTimes(1);
});

it("does not interpret a failed database inspection as an empty database", async () => {
  const failure = new Error("database read failed");
  models.User.count.mockRejectedValue(failure);
  await expect(seedMockData()).rejects.toBe(failure);
  for (const item of Object.values(models)) {expect(item.bulkCreate).not.toHaveBeenCalled();}
});

it("preserves an already populated database", async () => {
  models.User.count.mockResolvedValue(1);
  expect(await seedMockData()).toBe(false);
  for (const item of Object.values(models)) {expect(item.bulkCreate).not.toHaveBeenCalled();}
});

it("propagates booking generation failures instead of reporting successful initialization", async () => {
  const failure = new Error("booking generation exhausted");
  generateBookings.mockRejectedValue(failure);
  await expect(seedMockData({ force: true })).rejects.toBe(failure);
  expect(models.Booking.bulkCreate).not.toHaveBeenCalled();
});

it("passes the inserted users with database IDs to booking generation", async () => {
  const createdUsers = [{ id: "database-user-id", name: "Test fixture" }];
  models.User.bulkCreate.mockResolvedValue(createdUsers);
  const failure = new Error("stop after checking the identity handoff");
  generateBookings.mockRejectedValue(failure);
  await expect(seedMockData({ force: true })).rejects.toBe(failure);
  expect(models.User.bulkCreate).toHaveBeenCalledWith(expect.any(Array), { returning: true });
  expect(generateBookings).toHaveBeenCalledWith(expect.objectContaining({ users: createdUsers }));
});

it("rejects stored counters that disagree with the shared inventory calculation", async () => {
  generateBookings.mockResolvedValue({ bookings: [], performanceUpdates: [] });
  models.Performance.findAll.mockResolvedValueOnce([]).mockResolvedValueOnce([
    { id: 1, totalSeats: 1, bookedSeats: 0, availableSeats: 1 },
  ]);
  calculatePerformanceAvailability.mockReturnValue([{ id: 1, totalSeats: 1, bookedSeats: 0, availableSeats: 0 }]);
  await expect(seedMockData({ force: true })).rejects.toThrow("Seed inventory does not match seat claims");
});
