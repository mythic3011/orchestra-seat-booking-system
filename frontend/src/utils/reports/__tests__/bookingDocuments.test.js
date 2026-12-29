// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import QRCode from "qrcode";
import { InvoiceGenerator } from "../invoiceGenerator.js";
import { TicketGenerator, downloadTickets } from "../ticketGenerator.js";
import { loadPdfMake } from "../pdfUtils.js";
import * as pdfUtils from "../pdfUtils.js";
import { formatCurrency } from "@utils/utils.js";

const base = { id: "b1", performanceId: 7, bookingDate: "2026-01-02T12:00:00Z", amount: "40.00", status: "confirmed" };
const performance = { id: 7, title: "Concert", date: "2027-01-01T12:00:00Z", venueName: "Hall" };
const tickets = [
  { seatId: "stalls-a1", seatLabel: "A1", ticketTypeName: "Adult", section: "Stalls", price: 25 },
  { seatId: "stalls-a2", seatLabel: "A2", ticketTypeName: "Student", section: "Stalls", price: 15 },
];
const customer = { name: "Ada & Co.", email: "fixture@example.test" };

afterEach(() => vi.restoreAllMocks());

function seatTable(definition) {
  return definition.content.find((node) => node.table?.headerRows === 1).table.body;
}

for (const [name, generator] of [["ticket", TicketGenerator], ["invoice", InvoiceGenerator]]) {
  test(`${name} includes current ticket assignments with their exact names and prices`, async () => {
    const definition = await generator.generatePDFDefinition({ ...base, seatTickets: tickets }, performance, customer);
    const rows = seatTable(definition);
    expect(rows[1].map((cell) => cell.text)).toContain("A1");
    expect(rows[1].map((cell) => cell.text)).toContain("Adult");
    expect(rows[1].map((cell) => cell.text)).toContain(formatCurrency(25));
    expect(rows[2].map((cell) => cell.text)).toContain("A2");
    expect(rows[2].map((cell) => cell.text)).toContain("Student");
    expect(rows[2].map((cell) => cell.text)).toContain(formatCurrency(15));
  });

  test(`${name} prefers current tickets over stale legacy mappings`, async () => {
    const definition = await generator.generatePDFDefinition({ ...base, seatTickets: tickets,
      seats: ["old-b1"], seatTicketTypes: { "old-b1": { name: "Obsolete", price: 99 } },
    }, performance, customer);
    const serialized = JSON.stringify(seatTable(definition));
    expect(serialized).toContain("A1");
    expect(serialized).not.toContain("Obsolete");
  });

  test(`${name} retains legacy seats when a ticket mapping is empty`, async () => {
    const definition = await generator.generatePDFDefinition({ ...base, seatTicketTypes: {}, seats: [
      { fullId: "stalls-a1", displayLabel: "Front A1" }, "stalls-a2",
    ], ticketType: "Adult" }, performance, customer);
    const rows = seatTable(definition);
    expect(rows[1][0].text).toBe("Front A1");
    expect(rows[2][0].text).toBe("A2");
    expect(rows[1].map((cell) => cell.text)).toContain(formatCurrency(20));
  });

  test(`${name} resolves a nested venue name into PDF text`, async () => {
    const definition = await generator.generatePDFDefinition({ ...base, seatTickets: tickets }, {
      ...performance, venueName: undefined, venue: { name: "Recital Hall" },
    }, customer);
    expect(JSON.stringify(definition.content)).toContain("\"Recital Hall\"");
    expect(JSON.stringify(definition.content)).not.toContain("\"name\":\"Recital Hall\"");
  });

  test(`${name} preserves nonempty legacy ticket mappings and their prices`, async () => {
    const definition = await generator.generatePDFDefinition({ ...base,
      seatTicketTypes: { "stalls-a1": { name: "Adult", price: 40 } },
    }, performance, customer);
    const row = seatTable(definition)[1].map((cell) => cell.text);
    expect(row).toContain("A1");
    expect(row).toContain("Adult");
    expect(row).toContain(formatCurrency(40));
  });
}

test("ticket QR data includes the same current seat IDs as the document", async () => {
  const qr = vi.spyOn(TicketGenerator, "generateQRCode");
  await TicketGenerator.generatePDFDefinition({ ...base, seatTickets: tickets }, performance, customer);
  expect(qr.mock.calls[0][0].seats).toEqual(["stalls-a1", "stalls-a2"]);
});

test("both definitions produce actual PDF buffers with the installed fonts", async () => {
  const pdfMake = await loadPdfMake();
  for (const generator of [TicketGenerator, InvoiceGenerator]) {
    const definition = await generator.generatePDFDefinition({ ...base, seatTickets: tickets }, {
      ...performance, venueName: undefined, venue: { name: "Recital Hall" },
    }, customer);
    const buffer = await new Promise((resolve) => pdfMake.createPdf(definition).getBuffer(resolve));
    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(1000);
  }
}, 15000);

function documentNodes(value) {
  if (!value || typeof value !== "object") { return []; }
  return [value, ...Object.values(value).flatMap(documentNodes)];
}

test.each([
  ["confirmed", "pending", "PENDING"],
  ["confirmed", "refunded", "REFUNDED"],
  ["confirmed", "failed", "FAILED"],
  ["cancelled", "paid", "PAID"],
  ["confirmed", "paid", "PAID"],
  ["pending", "pending", "PENDING"],
  ["confirmed", undefined, "UNKNOWN"],
])("invoice booking status %s retains payment status %s as %s", (status, paymentStatus, expected) => {
  const definition = InvoiceGenerator.generatePDFDefinition({ ...base, status, paymentStatus }, performance, customer);
  const payment = documentNodes(definition.content).find((node) => ["statusPaid", "statusPending"].includes(node.style));
  expect(payment.text).toBe(expected);
});

test("invoice does not invent a payment method for a record without one", () => {
  const definition = InvoiceGenerator.generatePDFDefinition(base, performance, customer);
  const paymentValues = documentNodes(definition.content).filter((node) => node.style === "paymentValue");
  expect(paymentValues[0].text).toBe("Unknown");
});

test("oversized QR data rejects instead of returning an unusable image", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(TicketGenerator.generateQRCode({ value: "x".repeat(100000) })).rejects.toThrow();
});

test.each(["downloadAsPDF", "printTicket", "openTicket"])("ticket %s stops before PDF output when QR encoding fails", async (method) => {
  const failure = new Error("fixture QR encoder failure");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(QRCode, "toDataURL").mockRejectedValue(failure);
  const output = { download: vi.fn(), print: vi.fn(), open: vi.fn() };
  const loader = vi.spyOn(pdfUtils, "loadPdfMake").mockResolvedValue({ createPdf: vi.fn(() => output) });
  await expect(TicketGenerator[method]({ ...base, seatTickets: tickets }, performance, customer)).rejects.toBe(failure);
  expect(loader).not.toHaveBeenCalled();
  for (const action of Object.values(output)) { expect(action).not.toHaveBeenCalled(); }
});

test("bulk ticket output resolves showtime zero with the same identity rule", async () => {
  vi.useFakeTimers();
  try {
    const showtime = { id: 0, dateTime: "2031-04-10T12:00:00Z" };
    const perf = { ...performance, showtimes: [showtime] };
    const booking = { ...base, showtimeId: 0, userId: "12" };
    const currentCustomer = { ...customer, id: 12 };
    const output = vi.spyOn(TicketGenerator, "downloadAsPDF").mockResolvedValue();
    const pending = downloadTickets([booking], [perf], [currentCustomer]);
    await vi.runAllTimersAsync();
    await pending;
    expect(output).toHaveBeenCalledExactlyOnceWith(booking, perf, currentCustomer, showtime);
  } finally {
    vi.useRealTimers();
  }
});
