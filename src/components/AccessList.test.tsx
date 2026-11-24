import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";

import i18n from "../i18n";
import { OvhClient } from "../api/client";
import { REGIONS } from "../core/regions";
import { ADMIN_RULES, certbotRules } from "../core/rules";
import type { Credential } from "../core/types";
import { fakeFetch, type FakeRoutes } from "../test-utils/fake-fetch";
import { AccessList } from "./AccessList";

const API = REGIONS.eu.apiBase;
const application = { applicationId: 10, applicationKey: "AK", name: "troussovh", description: "", status: "active" };

function credential(id: number, overrides: Partial<Credential> = {}): Credential {
  return {
    credentialId: id,
    applicationId: 10,
    status: "validated",
    creation: `2026-0${id}-01T10:00:00Z`,
    expiration: null,
    lastUse: null,
    rules: [],
    allowedIPs: null,
    ovhSupport: false,
    ...overrides,
  };
}

const session = credential(3, { rules: [...ADMIN_RULES] });
const certbot = credential(1, { rules: certbotRules(["example.com"]), allowedIPs: ["203.0.113.10"] });
const other = credential(2, { rules: [{ method: "GET", path: "/me" }] });

// HTMLDialogElement methods are missing from jsdom.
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

function setup(extraRoutes: FakeRoutes = {}) {
  const fake = fakeFetch(API, {
    "GET /auth/time": { json: 0 },
    "GET /me/api/credential": { json: [1, 2, 3] },
    "GET /me/api/credential/1": { json: certbot },
    "GET /me/api/credential/2": { json: other },
    "GET /me/api/credential/3": { json: session },
    "GET /me/api/credential/1/application": { json: application },
    "GET /me/api/credential/2/application": { status: 404, json: { message: "gone" } },
    "GET /me/api/credential/3/application": { json: application },
    ...extraRoutes,
  });
  const client = new OvhClient({
    region: REGIONS.eu,
    applicationKey: "AK",
    applicationSecret: "AS",
    consumerKey: "adminCK",
    fetchFn: fake.fetchFn,
    nowSeconds: () => 0,
  });
  const onSessionLost = vi.fn();
  const onCreate = vi.fn();
  render(
    <AccessList
      session={{ client, credential: session }}
      onSessionLost={onSessionLost}
      onCreate={onCreate}
      refreshToken={0}
    />,
  );
  return { fake, onSessionLost, onCreate };
}

test("shows certbot accesses by domain, other rights, and the current session", async () => {
  setup();
  const certbotTag = await screen.findByRole("article", { name: "example.com" });
  expect(within(certbotTag).getByText("IPs: 203.0.113.10")).toBeInTheDocument();
  expect(within(certbotTag).getByRole("button", { name: "Revoke" })).toBeInTheDocument();
  const tags = screen.getAllByRole("article");
  // The session first, then the newest: #2 (February) before #1 (January).
  expect(tags.map((tag) => tag.getAttribute("aria-label"))).toEqual(["Other rights", "Other rights", "example.com"]);
  const sessionTag = tags[0];
  expect(sessionTag).toBeDefined();
  expect(within(sessionTag as HTMLElement).getByText("this session")).toBeInTheDocument();
  expect(within(sessionTag as HTMLElement).queryByRole("button", { name: "Revoke" })).toBeNull();
  expect(screen.getByText("API accesses (3)")).toBeInTheDocument();
});

test("details show the rules and the application", async () => {
  const user = userEvent.setup();
  setup();
  const certbotTag = await screen.findByRole("article", { name: "example.com" });
  await user.click(within(certbotTag).getByRole("button", { name: "Details" }));
  expect(within(certbotTag).getByText(/DELETE \/domain\/zone\/example\.com\/record\/\*/)).toBeInTheDocument();
  expect(within(certbotTag).getByText("Application: troussovh (AK)")).toBeInTheDocument();
  const otherTag = screen.getAllByRole("article", { name: "Other rights" })[1] as HTMLElement;
  await user.click(within(otherTag).getByRole("button", { name: "Details" }));
  expect(within(otherTag).getByText("Application: unknown (deleted?)")).toBeInTheDocument();
});

test("revoking asks for confirmation, then deletes the access", async () => {
  const user = userEvent.setup();
  const { fake } = setup({ "DELETE /me/api/credential/1": { json: null } });
  const certbotTag = await screen.findByRole("article", { name: "example.com" });

  await user.click(within(certbotTag).getByRole("button", { name: "Revoke" }));
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("Access #1 (example.com)");
  expect(dialog).toHaveTextContent("cannot be undone");
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(fake.requests.some((request) => request.method === "DELETE")).toBe(false);

  await user.click(within(certbotTag).getByRole("button", { name: "Revoke" }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Revoke" }));
  await waitFor(() => expect(screen.queryByRole("article", { name: "example.com" })).toBeNull());
  expect(fake.requests.filter((request) => request.method === "DELETE").map((request) => request.url)).toEqual([
    `${API}/me/api/credential/1`,
  ]);
});

test("an access that vanished since the id list was read is skipped", async () => {
  setup({
    "GET /me/api/credential": { json: [1, 2, 3, 9] },
    "GET /me/api/credential/9": {
      status: 404,
      json: { message: "The requested object (credentialId = 9) does not exist" },
    },
  });
  expect(await screen.findByText("API accesses (3)")).toBeInTheDocument();
  expect(screen.getAllByRole("article")).toHaveLength(3);
});

test("session lost: an invalid admin key ends the session", async () => {
  const { onSessionLost } = setup({
    "GET /me/api/credential": { status: 403, json: { message: "This credential is not valid" } },
  });
  await waitFor(() => expect(onSessionLost).toHaveBeenCalledOnce());
});

test("other errors are shown", async () => {
  setup({ "GET /me/api/credential": { status: 500, json: { message: "Internal server error" } } });
  expect(await screen.findByRole("alert")).toHaveTextContent("OVH API error: Internal server error");
});

test("the new-access tag asks to create one", async () => {
  const user = userEvent.setup();
  const { onCreate } = setup();
  await user.click(await screen.findByRole("button", { name: "New access" }));
  expect(onCreate).toHaveBeenCalledOnce();
});

test("revoking an access already revoked elsewhere just removes it", async () => {
  const user = userEvent.setup();
  setup({ "DELETE /me/api/credential/1": { status: 404, json: { message: "The requested object does not exist" } } });
  const certbotTag = await screen.findByRole("article", { name: "example.com" });
  await user.click(within(certbotTag).getByRole("button", { name: "Revoke" }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Revoke" }));
  await waitFor(() => expect(screen.queryByRole("article", { name: "example.com" })).toBeNull());
  expect(screen.queryByRole("alert")).toBeNull();
});
