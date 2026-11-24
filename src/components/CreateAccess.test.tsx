import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";

import i18n from "../i18n";
import { OvhClient } from "../api/client";
import { renderCertbotCommand, renderOvhIni } from "../core/certbot";
import { REGIONS } from "../core/regions";
import { ADMIN_RULES, certbotRules } from "../core/rules";
import type { CredentialStatus } from "../core/types";
import { saveKeyring } from "../storage";
import { fakeFetch, type FakeRoutes } from "../test-utils/fake-fetch";
import { CreateAccess } from "./CreateAccess";

const API = REGIONS.eu.apiBase;
const pending = { status: 403, json: { message: "This credential is not valid" } };

function credential(id: number, status: CredentialStatus) {
  return {
    credentialId: id,
    applicationId: 10,
    status,
    creation: "2026-11-24T10:00:00Z",
    expiration: null,
    lastUse: null,
    rules: [],
    allowedIPs: null,
    ovhSupport: false,
  };
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

beforeEach(async () => {
  await i18n.changeLanguage("en");
});

function setup(routes: FakeRoutes = {}) {
  const fake = fakeFetch(API, {
    "GET /auth/time": { json: 0 },
    "GET /domain/zone": { json: ["example.com", "exemple.fr", "autre.fr"] },
    "POST /auth/credential": {
      json: { consumerKey: "newCK", validationUrl: "https://example.test/validate", state: "pendingValidation" },
    },
    "GET /auth/currentCredential": [pending, { json: credential(77, "validated") }],
    ...routes,
  });
  const client = new OvhClient({
    region: REGIONS.eu,
    applicationKey: "AK",
    applicationSecret: "AS",
    consumerKey: "adminCK",
    fetchFn: fake.fetchFn,
    nowSeconds: () => 0,
  });
  const openUrl = vi.fn();
  const onDone = vi.fn();
  const onCancel = vi.fn();
  const onSessionLost = vi.fn();
  render(
    <CreateAccess
      session={{ client, credential: { ...credential(3, "validated"), rules: [...ADMIN_RULES] } }}
      openUrl={openUrl}
      onDone={onDone}
      onCancel={onCancel}
      onSessionLost={onSessionLost}
      pollIntervalMs={1}
    />,
  );
  return { fake, openUrl, onDone, onCancel, onSessionLost };
}

const submitName = "Create and validate at OVH";

test("lists the zones, requires a domain and previews the exact rules", async () => {
  const user = userEvent.setup();
  setup();
  const zone = await screen.findByRole("button", { name: "exemple.fr" });
  expect(screen.getByRole("button", { name: submitName })).toBeDisabled();
  await user.click(zone);
  await user.click(screen.getByRole("button", { name: "example.com" }));
  expect(zone).toHaveAttribute("aria-pressed", "true");
  const preview = certbotRules(["exemple.fr", "example.com"])
    .map((rule) => `${rule.method.padEnd(6)} ${rule.path}`)
    .join("\n");
  expect(screen.getByTestId("rules-preview").textContent).toBe(preview);
  expect(screen.getByRole("button", { name: submitName })).toBeEnabled();
});

test("names invalid IPs and blocks the submission", async () => {
  const user = userEvent.setup();
  setup();
  await user.click(await screen.findByRole("button", { name: "example.com" }));
  await user.type(screen.getByLabelText("Restrict to IPs (optional)"), "203.0.113.10, nope");
  expect(screen.getByText("Invalid entries: nope")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: submitName })).toBeDisabled();
});

test("creates the access, waits for validation and hands over ovh.ini", async () => {
  const user = userEvent.setup();
  const { fake, openUrl, onDone } = setup();
  await user.click(await screen.findByRole("button", { name: "example.com" }));
  await user.click(screen.getByRole("button", { name: submitName }));

  await waitFor(() => expect(openUrl).toHaveBeenCalledWith("https://example.test/validate"));
  const request = fake.requests.find((call) => call.method === "POST");
  expect(request?.headers["x-ovh-application"]).toBe("AK");
  expect(JSON.parse(request?.body ?? "")).toEqual({ accessRules: certbotRules(["example.com"]) });

  expect(await screen.findByText("Access #77 validated")).toBeInTheDocument();
  expect(screen.getByText(/will never be shown again/)).toBeInTheDocument();
  expect(screen.getByTestId("ovh-ini").textContent).toBe(
    renderOvhIni({ endpoint: "ovh-eu", applicationKey: "AK", applicationSecret: "AS", consumerKey: "newCK" }),
  );
  expect(screen.getByTestId("certbot-command").textContent).toBe(renderCertbotCommand(["example.com"]));
  const polled = fake.requests.filter((call) => call.url.endsWith("/auth/currentCredential"));
  expect(polled.at(-1)?.headers["x-ovh-consumer"]).toBe("newCK");

  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(onDone).toHaveBeenCalledOnce();
});

test("with allowed IPs, the validation is seen through the admin key", async () => {
  const user = userEvent.setup();
  const created = {
    ...credential(77, "validated"),
    rules: certbotRules(["example.com"]),
    allowedIPs: ["203.0.113.10/32"],
  };
  const { fake } = setup({
    // The new key cannot be used from this browser: its IP is not allowed.
    "GET /auth/currentCredential": { status: 403, json: { message: "This IP is not allowed" } },
    "GET /me/api/credential": [{ json: [1] }, { json: [1] }, { json: [1, 77] }],
    "GET /me/api/credential/77": { json: created },
  });
  await user.click(await screen.findByRole("button", { name: "example.com" }));
  await user.type(screen.getByLabelText("Restrict to IPs (optional)"), "203.0.113.10");
  await user.click(screen.getByRole("button", { name: submitName }));

  expect(await screen.findByText("Access #77 validated")).toBeInTheDocument();
  expect(JSON.parse(fake.requests.find((call) => call.method === "POST")?.body ?? "")).toEqual({
    accessRules: certbotRules(["example.com"]),
    allowedIPs: ["203.0.113.10"],
  });
  expect(screen.getByTestId("ovh-ini").textContent).toContain("dns_ovh_consumer_key = newCK");
  const adminCalls = fake.requests.filter((call) => call.url.endsWith("/me/api/credential"));
  expect(adminCalls.every((call) => call.headers["x-ovh-consumer"] === "adminCK")).toBe(true);
});

test("reminds to pick the Unlimited validity while waiting", async () => {
  const user = userEvent.setup();
  setup({ "GET /auth/currentCredential": [pending] });
  await user.click(await screen.findByRole("button", { name: "example.com" }));
  await user.click(screen.getByRole("button", { name: submitName }));
  expect(await screen.findByText(/pick the “Unlimited” validity/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Back to the form" }));
  expect(screen.getByRole("button", { name: submitName })).toBeEnabled();
});

test("another application needs its key and secret, and is used for the request", async () => {
  const user = userEvent.setup();
  const { fake } = setup();
  await user.click(await screen.findByRole("button", { name: "example.com" }));
  await user.click(screen.getByRole("radio", { name: "Another application" }));
  expect(screen.getByRole("button", { name: submitName })).toBeDisabled();
  await user.type(screen.getByLabelText("Application Key"), "otherAK");
  await user.type(screen.getByLabelText("Application Secret"), "otherAS");
  await user.click(screen.getByRole("button", { name: submitName }));

  expect(await screen.findByText("Access #77 validated")).toBeInTheDocument();
  expect(fake.requests.find((call) => call.method === "POST")?.headers["x-ovh-application"]).toBe("otherAK");
  expect(screen.getByTestId("ovh-ini").textContent).toContain("dns_ovh_application_secret = otherAS");
});

test("a refused validation lets the user go back to the form", async () => {
  const user = userEvent.setup();
  setup({ "GET /auth/currentCredential": [pending, { json: credential(77, "refused") }] });
  await user.click(await screen.findByRole("button", { name: "example.com" }));
  await user.click(screen.getByRole("button", { name: submitName }));
  expect(await screen.findByText("The key was refused on the OVH page.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Back to the form" }));
  expect(screen.getByRole("button", { name: "example.com" })).toHaveAttribute("aria-pressed", "true");
});

test("cancel closes the dialog", async () => {
  const user = userEvent.setup();
  const { onCancel } = setup();
  await user.click(await screen.findByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(onCancel).toHaveBeenCalledOnce());
});

test("an admin key rejected while listing zones ends the session", async () => {
  const { onSessionLost } = setup({
    "GET /domain/zone": { status: 403, json: { message: "This credential is not valid" } },
  });
  await waitFor(() => expect(onSessionLost).toHaveBeenCalledOnce());
});

test("a wrong key for another application does not end the session", async () => {
  const user = userEvent.setup();
  const { onSessionLost } = setup({
    "POST /auth/credential": { status: 403, json: { message: "Invalid application key" } },
  });
  await user.click(await screen.findByRole("button", { name: "example.com" }));
  await user.click(screen.getByRole("radio", { name: "Another application" }));
  await user.type(screen.getByLabelText("Application Key"), "wrongAK");
  await user.type(screen.getByLabelText("Application Secret"), "otherAS");
  await user.click(screen.getByRole("button", { name: submitName }));
  expect(await screen.findByText(/OVH rejected the keys/)).toBeInTheDocument();
  expect(onSessionLost).not.toHaveBeenCalled();
});

test("another application can be picked from the keyring", async () => {
  localStorage.clear();
  saveKeyring([
    { applicationKey: "AK", applicationSecret: "AS", label: "admin", region: "eu" },
    { applicationKey: "WEBAK", applicationSecret: "WEBAS", label: "web", region: "eu" },
    { applicationKey: "CAAK", applicationSecret: "CAAS", label: "canada", region: "ca" },
  ]);
  const user = userEvent.setup();
  const { fake } = setup();
  await user.click(await screen.findByRole("button", { name: "example.com" }));
  await user.click(screen.getByRole("radio", { name: "Another application" }));
  const select = screen.getByRole("combobox", { name: "Application" });
  // The session's own application is the first choice, and other regions' entries are not offered.
  expect([...select.querySelectorAll("option")].map((option) => option.textContent)).toEqual(["web", "Type keys…"]);
  expect(select).toHaveValue("WEBAK");
  expect(screen.queryByLabelText("Application Secret")).toBeNull();
  await user.click(screen.getByRole("button", { name: submitName }));

  expect(await screen.findByText("Access #77 validated")).toBeInTheDocument();
  expect(fake.requests.find((call) => call.method === "POST")?.headers["x-ovh-application"]).toBe("WEBAK");
  expect(screen.getByTestId("ovh-ini").textContent).toContain("dns_ovh_application_secret = WEBAS");
});
