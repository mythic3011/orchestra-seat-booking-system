import { afterEach, expect, it } from "vitest";
import { Navbar } from "../../../components/layout/Navbar.js";

afterEach(() => document.body.replaceChildren());

it.each([
  "<img src=x onerror=\"alert(1)\">",
  "</div><svg onload=\"alert(1)\">",
  "Alvin & \"Friends\" <Orchestra>",
])("renders sidebar identity as literal text: %s", (name) => {
  document.body.innerHTML = Navbar.renderMobileSidebarContent("user", name);
  const label = document.querySelector(".text-white.font-medium");
  expect(label.textContent).toBe(name);
  expect(label.children).toHaveLength(0);
  expect(document.querySelector("svg, img, [onload]")).toBeNull();
});

it("renders a role value as text rather than markup", () => {
  const role = "<img src=x onerror=\"alert(1)\">";
  document.body.innerHTML = Navbar.renderMobileSidebarContent(role, "Alvin");
  expect(document.querySelector(".capitalize").textContent).toBe(role);
  expect(document.querySelector("img")).toBeNull();
});

it("keeps anonymous navigation available", () => {
  document.body.innerHTML = Navbar.renderMobileSidebarContent(null, null);
  expect(document.body.textContent).toContain("Login");
  expect(document.body.textContent).toContain("Browse Performances");
});
