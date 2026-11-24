import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

import i18n from "../i18n";
import type { KeyringEntry } from "../core/keyring";
import { REGIONS } from "../core/regions";
import { ADMIN_RULES } from "../core/rules";
import { loadKeyring, saveKeyring } from "../storage";
import { fakeFetch } from "../test-utils/fake-fetch";
import { SessionScreen } from "./SessionScreen";

const API = REGIONS.eu.apiBase;
const credential = {
  credentialId: 42,
  applicationId: 10,
  status: "validated",
  creation: "2026-11-24T10:00:00+01:00",
  expiration: "2026-11-24T11:00:00+01:00",
  lastUse: null,
  rules: ADMIN_RULES,
  allowedIPs: null,
  ovhSupport: false,
};
const web: KeyringEntry = { applicationKey: "WEBAK", applicationSecret: "WEBAS", label: "web", region: "eu" };
const tab: KeyringEntry = { applicationKey: "TABAK", applicationSecret: "TABAS", label: "", region: "eu" };
const canada: KeyringEntry = { applicationKey: "CAAK", applicationSecret: "CAAS", label: "canada", region: "ca" };

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  await i18n.changeLanguage("en");
});

function setup() {
  const fake = fakeFetch(API, {
    "GET /auth/time": { json: 1_700_000_000 },
    "POST /auth/credential": {
      json: { consumerKey: "adminCK", validationUrl: "https://example.test/validate", state: "pendingValidation" },
    },
    "GET /auth/currentCredential": [
      { status: 403, json: { message: "This credential is not valid" } },
      { json: credential },
    ],
  });
  const openUrl = vi.fn();
  const onOpened = vi.fn();
  render(
    <SessionScreen
      region={REGIONS.eu}
      fetchFn={fake.fetchFn}
      openUrl={openUrl}
      onOpened={onOpened}
      pollIntervalMs={1}
    />,
  );
  return { fake, openUrl, onOpened };
}

async function typeNewApplication(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Application Key"), "AK");
  await user.type(screen.getByLabelText("Application Secret"), "AS");
  await user.type(screen.getByLabelText("Label (optional)"), "admin");
}

test("opens an admin session with new keys and adds them to the keyring", async () => {
  const user = userEvent.setup();
  const { fake, openUrl, onOpened } = setup();
  expect(screen.getByRole("combobox", { name: "Application" })).toHaveValue("new");
  await typeNewApplication(user);
  await user.click(screen.getByRole("button", { name: "Open a session at OVH" }));

  await waitFor(() => expect(onOpened).toHaveBeenCalledOnce());
  const request = fake.requests.find((call) => call.method === "POST");
  expect(request?.headers["x-ovh-application"]).toBe("AK");
  expect(JSON.parse(request?.body ?? "")).toEqual({ accessRules: ADMIN_RULES });
  expect(openUrl).toHaveBeenCalledWith("https://example.test/validate");
  expect(sessionStorage.getItem("troussovh:admin-ck")).toBe("adminCK");
  expect(loadKeyring()).toEqual([{ applicationKey: "AK", applicationSecret: "AS", label: "admin", region: "eu" }]);
  // This tab keeps its own copy, so another tab remembering other keys cannot break its resume.
  expect(JSON.parse(sessionStorage.getItem("troussovh:app") ?? "")).toEqual({
    applicationKey: "AK",
    applicationSecret: "AS",
  });
  expect(onOpened.mock.calls[0]?.[0].credential.credentialId).toBe(42);
});

test("does not add the keys to the keyring when unchecked", async () => {
  const user = userEvent.setup();
  const { onOpened } = setup();
  await typeNewApplication(user);
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Open a session at OVH" }));
  await waitFor(() => expect(onOpened).toHaveBeenCalledOnce());
  expect(loadKeyring()).toEqual([]);
});

test("offers the region's keyring entries and preselects this tab's application", async () => {
  saveKeyring([web, tab, canada]);
  sessionStorage.setItem("troussovh:app", JSON.stringify({ applicationKey: "TABAK", applicationSecret: "TABAS" }));
  const user = userEvent.setup();
  const { fake, onOpened } = setup();
  const select = screen.getByRole("combobox", { name: "Application" });
  expect(select).toHaveValue("TABAK");
  expect([...select.querySelectorAll("option")].map((option) => option.textContent)).toEqual([
    "web",
    "TABAK",
    "New application…",
  ]);
  expect(screen.queryByLabelText("Application Secret")).toBeNull();
  await user.selectOptions(select, "WEBAK");
  await user.click(screen.getByRole("button", { name: "Open a session at OVH" }));
  await waitFor(() => expect(onOpened).toHaveBeenCalledOnce());
  expect(fake.requests.find((call) => call.method === "POST")?.headers["x-ovh-application"]).toBe("WEBAK");
});

test("forgets the selected application without a session", async () => {
  saveKeyring([web, canada]);
  vi.spyOn(globalThis, "confirm").mockReturnValue(true);
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole("button", { name: "Forget this application" }));
  expect(loadKeyring()).toEqual([canada]);
  expect(screen.getByRole("combobox", { name: "Application" })).toHaveValue("new");
});

test("keeps the application when the forget is not confirmed", async () => {
  saveKeyring([web]);
  vi.spyOn(globalThis, "confirm").mockReturnValue(false);
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole("button", { name: "Forget this application" }));
  expect(loadKeyring()).toEqual([web]);
});

test("shows the expired-session notice and the create-application link", () => {
  const fake = fakeFetch(API, {});
  render(
    <SessionScreen region={REGIONS.eu} fetchFn={fake.fetchFn} openUrl={vi.fn()} onOpened={vi.fn()} notice="expired" />,
  );
  expect(screen.getByText(/admin session has ended/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Create an OVH application" })).toHaveAttribute(
    "href",
    REGIONS.eu.createAppUrl,
  );
});

test("reports an OVH error", async () => {
  const user = userEvent.setup();
  const fake = fakeFetch(API, {
    "POST /auth/credential": { status: 403, json: { message: "Invalid application key" } },
  });
  render(<SessionScreen region={REGIONS.eu} fetchFn={fake.fetchFn} openUrl={vi.fn()} onOpened={vi.fn()} />);
  await typeNewApplication(user);
  await user.click(screen.getByRole("button", { name: "Open a session at OVH" }));
  expect(await screen.findByText(/OVH rejected the keys/)).toBeInTheDocument();
});
