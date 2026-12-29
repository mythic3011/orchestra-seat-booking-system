import { afterEach, expect, test, vi } from "vitest";
import { FormComponents } from "../../../components/FormComponents.js";
vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));
vi.mock("@services/apiClient.js", () => ({ ticketTypeAPI: {}, handleApiError: vi.fn() }));
vi.mock("@/store/constants.js", () => ({ constants: {}, SYSTEM_TICKET_TYPE_IDS: [] }));
import settings from "../../../pages/admin/SettingsPage.js";
afterEach(() => { document.body.innerHTML = ""; });
test("disabled action buttons suppress native activation", () => {
  document.body.innerHTML = FormComponents.actionButton({ icon: "fa-trash", disabled: true });
  const button = document.querySelector("button");
  const click = vi.fn(); button.addEventListener("click", click); button.click();
  expect(button.disabled).toBe(true); expect(click).not.toHaveBeenCalled();
});
test("custom action classes retain the component presentation", () => {
  document.body.innerHTML = FormComponents.actionButton({ icon: "fa-copy", className: "duplicate-ticket-type-btn" });
  const button = document.querySelector("button");
  expect(button.classList.contains("duplicate-ticket-type-btn")).toBe(true);
  expect(button.classList.contains("inline-flex")).toBe(true);
});
test("default ticket cards disable delete and preserve action styling", () => {
  document.body.innerHTML = settings.renderTicketTypeCard({ id: "standard", name: "Standard", discount: 1 }, 0, true);
  expect(document.querySelector(".delete-ticket-type-btn").disabled).toBe(true);
  for (const button of document.querySelectorAll("button")) { expect(button.classList.contains("inline-flex")).toBe(true); }
});
test("custom ticket cards retain enabled action controls", () => {
  document.body.innerHTML = settings.renderTicketTypeCard({ id: "custom", name: "Custom", discount: 1 }, 0, false);
  expect(document.querySelector(".delete-ticket-type-btn").disabled).toBe(false);
  expect(document.querySelector(".edit-ticket-type-btn").dataset.id).toBe("custom");
});
