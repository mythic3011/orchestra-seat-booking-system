import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { ModifiedFieldTracker } from "@utils/forms/ModifiedFieldTracker.js";

vi.mock("sweetalert2", () => ({ default: { fire: vi.fn().mockResolvedValue({}), close: vi.fn() } }));
vi.mock("../PerformanceWizard.js", () => ({ PerformanceWizard: {
  updateAutoSaveStatus: vi.fn(), clearDraft: vi.fn(),
} }));
const { PerformanceWizardHandler } = await import("../PerformanceWizardHandler.js");

describe("showtime identity while editing", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("keeps existing IDs while parsing and submitting modified showtimes", async () => {
    const onSubmit = vi.fn();
    const handler = new PerformanceWizardHandler([], onSubmit);
    const parsed = handler.parseExistingPerformance({
      id: 1, title: "Performance", venueId: 2,
      showtimes: [{ id: "matinee", dateTime: "2099-01-01T12:00:00Z" }, { id: "evening", dateTime: "2099-01-02T12:00:00Z" }],
    });
    expect(parsed.showtimes.map((st) => st.id)).toEqual(["matinee", "evening"]);
    handler.formData = parsed;
    handler.isEditMode = true;
    handler.modifiedFieldTracker = new ModifiedFieldTracker(parsed);
    handler.formData.showtimes[0].time = "14:00";
    handler.modifiedFieldTracker.markModified("showtimes");
    handler.saveImageData = vi.fn().mockResolvedValue(null);
    await handler.submit();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].showtimes).toEqual([
      expect.objectContaining({ id: "matinee", time: "14:00" }),
      expect.objectContaining({ id: "evening" }),
    ]);
  });

  it("does not send an unchanged showtime collection when editing another field", async () => {
    const onSubmit = vi.fn();
    const handler = new PerformanceWizardHandler([], onSubmit);
    handler.formData = { title: "New title", showtimes: [{ id: "a", date: "2099-01-01", time: "12:00" }] };
    handler.isEditMode = true;
    handler.modifiedFieldTracker = new ModifiedFieldTracker(handler.formData);
    handler.modifiedFieldTracker.markModified("title");
    handler.saveImageData = vi.fn().mockResolvedValue(null);
    await handler.submit();
    expect(onSubmit).toHaveBeenCalledWith({ title: "New title" });
  });
});
