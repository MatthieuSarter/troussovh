import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

import "../i18n";
import { REGIONS } from "../core/regions";
import { ADMIN_RULES } from "../core/rules";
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

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  const { default: i18n } = await import("../i18n");
  await i18n.changeLanguage("en");
});

function setup(remember: boolean) {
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
  return { fake, openUrl, onOpened, remember };
}

test("opens an admin session with the admin rules and keeps the key in session storage", async () => {
  const user = userEvent.setup();
  const { fake, openUrl, onOpened } = setup(true);
  await user.type(screen.getByLabelText("Application Key"), "AK");
  await user.type(screen.getByLabelText("Application Secret"), "AS");
  await user.click(screen.getByRole("button", { name: "Open a session at OVH" }));

  await waitFor(() => expect(onOpened).toHaveBeenCalledOnce());
  const request = fake.requests.find((call) => call.method === "POST");
  expect(request?.headers["x-ovh-application"]).toBe("AK");
  expect(JSON.parse(request?.body ?? "")).toEqual({ accessRules: ADMIN_RULES });
  expect(openUrl).toHaveBeenCalledWith("https://example.test/validate");
  expect(sessionStorage.getItem("troussovh:admin-ck")).toBe("adminCK");
  expect(JSON.parse(localStorage.getItem("troussovh:app") ?? "")).toEqual({
    applicationKey: "AK",
    applicationSecret: "AS",
  });
  expect(onOpened.mock.calls[0]?.[0].credential.credentialId).toBe(42);
  // This tab keeps its own copy, so another tab remembering other keys cannot break its resume.
  expect(JSON.parse(sessionStorage.getItem("troussovh:app") ?? "")).toEqual({
    applicationKey: "AK",
    applicationSecret: "AS",
  });
});

test("does not remember the application keys when unchecked", async () => {
  const user = userEvent.setup();
  const { onOpened } = setup(false);
  await user.type(screen.getByLabelText("Application Key"), "AK");
  await user.type(screen.getByLabelText("Application Secret"), "AS");
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Open a session at OVH" }));

  await waitFor(() => expect(onOpened).toHaveBeenCalledOnce());
  expect(localStorage.getItem("troussovh:app")).toBeNull();
});

test("prefills remembered keys and shows the expired-session notice", async () => {
  localStorage.setItem("troussovh:app", JSON.stringify({ applicationKey: "AK", applicationSecret: "AS" }));
  const fake = fakeFetch(API, {});
  render(
    <SessionScreen region={REGIONS.eu} fetchFn={fake.fetchFn} openUrl={vi.fn()} onOpened={vi.fn()} notice="expired" />,
  );
  expect(screen.getByLabelText("Application Key")).toHaveValue("AK");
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
  await user.type(screen.getByLabelText("Application Key"), "bad");
  await user.type(screen.getByLabelText("Application Secret"), "AS");
  await user.click(screen.getByRole("button", { name: "Open a session at OVH" }));
  expect(await screen.findByText(/OVH rejected the keys/)).toBeInTheDocument();
});
