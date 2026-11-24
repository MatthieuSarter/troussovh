import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

import i18n from "./i18n";
import { App } from "./App";
import { REGIONS } from "./core/regions";
import { ADMIN_RULES } from "./core/rules";
import { fakeFetch, type FakeRoutes } from "./test-utils/fake-fetch";

const API = REGIONS.eu.apiBase;
const session = {
  credentialId: 3,
  applicationId: 10,
  status: "validated",
  creation: "2026-11-24T10:00:00Z",
  expiration: null,
  lastUse: null,
  rules: ADMIN_RULES,
  allowedIPs: null,
  ovhSupport: false,
};
const notValid = { status: 403, json: { message: "This credential is not valid" } };

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  await i18n.changeLanguage("en");
  // A session left by an earlier load of this tab.
  sessionStorage.setItem("troussovh:admin-ck", "adminCK");
  sessionStorage.setItem("troussovh:app", JSON.stringify({ applicationKey: "AK", applicationSecret: "AS" }));
  // An application remembered by an earlier version, migrated into the keyring at startup.
  localStorage.setItem("troussovh:app", JSON.stringify({ applicationKey: "AK", applicationSecret: "AS" }));
});

function renderApp(routes: FakeRoutes) {
  const fake = fakeFetch(API, { "GET /auth/time": { json: 0 }, ...routes });
  render(<App fetchFn={fake.fetchFn} openUrl={vi.fn()} />);
  return fake;
}

test("resumes the session of this tab after a reload", async () => {
  renderApp({
    "GET /auth/currentCredential": { json: session },
    "GET /me/api/credential": { json: [3] },
    "GET /me/api/credential/3": { json: session },
    "GET /me/api/credential/3/application": { json: { applicationId: 10, applicationKey: "AK", name: "t" } },
  });
  expect(await screen.findByText("API accesses (1)")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Close the session" })).toBeInTheDocument();
});

test("forgets a session whose key is no longer valid, and says so", async () => {
  renderApp({ "GET /auth/currentCredential": notValid });
  expect(await screen.findByText(/admin session has ended/)).toBeInTheDocument();
  expect(sessionStorage.getItem("troussovh:admin-ck")).toBeNull();
});

test("keeps the key when the API cannot be reached on reload", async () => {
  renderApp({ "GET /auth/currentCredential": { error: new TypeError("Failed to fetch") } });
  expect(await screen.findByRole("button", { name: "Open a session at OVH" })).toBeInTheDocument();
  expect(sessionStorage.getItem("troussovh:admin-ck")).toBe("adminCK");
});

test("resumes with this tab's application keys, not another tab's", async () => {
  localStorage.setItem("troussovh:app", JSON.stringify({ applicationKey: "otherAK", applicationSecret: "otherAS" }));
  const fake = renderApp({ "GET /auth/currentCredential": { json: session }, "GET /me/api/credential": { json: [] } });
  expect(await screen.findByText("API accesses (0)")).toBeInTheDocument();
  const resume = fake.requests.find((request) => request.url.endsWith("/auth/currentCredential"));
  expect(resume?.headers["x-ovh-application"]).toBe("AK");
});

test("the region cannot change while the admin key awaits validation", async () => {
  sessionStorage.clear();
  const user = userEvent.setup();
  renderApp({
    "POST /auth/credential": {
      json: { consumerKey: "adminCK", validationUrl: "https://example.test/validate", state: "pendingValidation" },
    },
    "GET /auth/currentCredential": notValid,
  });
  const region = await screen.findByRole("combobox", { name: "Region" });
  expect(region).toBeEnabled();
  await user.click(screen.getByRole("button", { name: "Open a session at OVH" }));
  await waitFor(() => expect(region).toBeDisabled());
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(region).toBeEnabled();
});

test("a key rejected mid-session returns to the session screen with a notice", async () => {
  renderApp({ "GET /auth/currentCredential": { json: session }, "GET /me/api/credential": notValid });
  expect(await screen.findByText(/admin session has ended/)).toBeInTheDocument();
  expect(sessionStorage.getItem("troussovh:admin-ck")).toBeNull();
});

test("closing the session revokes the admin key and forgets it", async () => {
  const fake = renderApp({
    "GET /auth/currentCredential": { json: session },
    "GET /me/api/credential": { json: [] },
    "DELETE /me/api/credential/3": { json: null },
  });
  (await screen.findByRole("button", { name: "Close the session" })).click();
  expect(await screen.findByRole("button", { name: "Open a session at OVH" })).toBeInTheDocument();
  expect(fake.requests.some((request) => request.method === "DELETE" && request.url.endsWith("/3"))).toBe(true);
  await waitFor(() => expect(sessionStorage.getItem("troussovh:admin-ck")).toBeNull());
});

test("migrates the application remembered by an earlier version into the keyring", async () => {
  renderApp({ "GET /auth/currentCredential": notValid });
  await screen.findByRole("button", { name: "Open a session at OVH" });
  expect(localStorage.getItem("troussovh:app")).toBeNull();
  expect(JSON.parse(localStorage.getItem("troussovh:apps") ?? "[]")).toEqual([
    { applicationKey: "AK", applicationSecret: "AS", label: "", region: "eu" },
  ]);
});

test("switches between the accesses and the applications, with both counts", async () => {
  const user = userEvent.setup();
  renderApp({
    "GET /auth/currentCredential": { json: session },
    "GET /me/api/credential": { json: [] },
    "GET /me/api/application": { json: [10] },
    "GET /me/api/application/10": {
      json: { applicationId: 10, applicationKey: "AK", name: "troussovh", description: "", status: "active" },
    },
  });
  const accessesTab = await screen.findByRole("button", { name: "API accesses (0)" });
  const applicationsTab = await screen.findByRole("button", { name: "Applications (1)" });
  expect(accessesTab).toHaveAttribute("aria-pressed", "true");
  await user.click(applicationsTab);
  expect(applicationsTab).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("article", { name: "troussovh" })).toBeVisible();
});

test("a tab shows no count until its list is loaded", async () => {
  renderApp({
    "GET /auth/currentCredential": { json: session },
    "GET /me/api/credential": { status: 500, json: { message: "boom" } },
    "GET /me/api/application": { json: [] },
  });
  expect(await screen.findByRole("button", { name: "Applications (1)" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "API accesses" })).toBeInTheDocument();
});
