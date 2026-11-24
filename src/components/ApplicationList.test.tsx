import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";

import i18n from "../i18n";
import { OvhClient } from "../api/client";
import type { KeyringEntry } from "../core/keyring";
import { REGIONS } from "../core/regions";
import { ADMIN_RULES } from "../core/rules";
import { loadKeyring, saveKeyring } from "../storage";
import { fakeFetch, type FakeRoutes } from "../test-utils/fake-fetch";
import { ApplicationList } from "./ApplicationList";

const API = REGIONS.eu.apiBase;
const app = (id: number, applicationKey: string, name: string) => ({
  applicationId: id,
  applicationKey,
  name,
  description: "",
  status: "active",
});
const sessionCredential = {
  credentialId: 3,
  applicationId: 10,
  status: "validated" as const,
  creation: "2026-11-24T10:00:00Z",
  expiration: null,
  lastUse: null,
  rules: [...ADMIN_RULES],
  allowedIPs: null,
  ovhSupport: false,
};
const sessionEntry: KeyringEntry = { applicationKey: "SESSAK", applicationSecret: "S", label: "", region: "eu" };
const webEntry: KeyringEntry = { applicationKey: "WEBAK", applicationSecret: "W", label: "web", region: "eu" };
const oldEntry: KeyringEntry = { applicationKey: "OLDAK", applicationSecret: "O", label: "old", region: "eu" };

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage("en");
  saveKeyring([sessionEntry, webEntry, oldEntry]);
});

function setup(routes: FakeRoutes = {}) {
  const fake = fakeFetch(API, {
    "GET /auth/time": { json: 0 },
    "GET /me/api/application": { json: [10, 11, 12] },
    "GET /me/api/application/10": { json: app(10, "SESSAK", "troussovh") },
    "GET /me/api/application/11": { json: app(11, "WEBAK", "certbot-web") },
    "GET /me/api/application/12": { json: app(12, "NOSECRET", "certbot-db") },
    ...routes,
  });
  const client = new OvhClient({
    region: REGIONS.eu,
    applicationKey: "SESSAK",
    applicationSecret: "S",
    consumerKey: "adminCK",
    fetchFn: fake.fetchFn,
    nowSeconds: () => 0,
  });
  const onSessionLost = vi.fn();
  const onDeleted = vi.fn();
  const onCount = vi.fn();
  render(
    <ApplicationList
      session={{ client, credential: sessionCredential }}
      onSessionLost={onSessionLost}
      onDeleted={onDeleted}
      onCount={onCount}
    />,
  );
  return { fake, onSessionLost, onDeleted, onCount };
}

test("merges OVH applications with the keyring", async () => {
  const { onCount } = setup();
  const session = await screen.findByRole("article", { name: "troussovh" });
  expect(within(session).getByText("this session")).toBeInTheDocument();
  expect(within(session).queryByRole("button", { name: "Delete at OVH" })).toBeNull();
  expect(within(session).queryByRole("button", { name: "Forget" })).toBeNull();
  expect(
    within(screen.getByRole("article", { name: "certbot-web" })).getByText("At OVH and in the keyring"),
  ).toBeVisible();
  const noSecret = screen.getByRole("article", { name: "certbot-db" });
  expect(within(noSecret).getByText("At OVH only (no secret stored)")).toBeVisible();
  expect(within(noSecret).queryByRole("button", { name: "Forget" })).toBeNull();
  const old = screen.getByRole("article", { name: "old" });
  expect(within(old).getByText("Keyring only (not found on this account)")).toBeVisible();
  expect(within(old).queryByRole("button", { name: "Delete at OVH" })).toBeNull();
  await waitFor(() => expect(onCount).toHaveBeenLastCalledWith(4));
});

test("adds the secret of an application known only at OVH", async () => {
  const user = userEvent.setup();
  setup();
  const tag = await screen.findByRole("article", { name: "certbot-db" });
  await user.click(within(tag).getByRole("button", { name: "Add the secret" }));
  await user.type(within(tag).getByLabelText("Application Secret"), "DBAS");
  await user.click(within(tag).getByRole("button", { name: "Save" }));
  expect(loadKeyring()).toContainEqual({
    applicationKey: "NOSECRET",
    applicationSecret: "DBAS",
    label: "",
    region: "eu",
  });
  expect(
    within(screen.getByRole("article", { name: "certbot-db" })).getByText("At OVH and in the keyring"),
  ).toBeVisible();
});

test("adds an application to the keyring, or updates a known one", async () => {
  const user = userEvent.setup();
  setup();
  await user.click(await screen.findByRole("button", { name: "Add an application" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("link", { name: "Create an OVH application" })).toHaveAttribute(
    "href",
    REGIONS.eu.createAppUrl,
  );
  await user.type(within(dialog).getByLabelText("Application Key"), "WEBAK");
  await user.type(within(dialog).getByLabelText("Application Secret"), "NEW");
  await user.type(within(dialog).getByLabelText("Label (optional)"), "web 2");
  await user.click(within(dialog).getByRole("button", { name: "Save" }));
  expect(loadKeyring()).toContainEqual({
    applicationKey: "WEBAK",
    applicationSecret: "NEW",
    label: "web 2",
    region: "eu",
  });
  expect(loadKeyring()).toHaveLength(3);
});

test("deletes an application at OVH after showing what depends on it", async () => {
  const user = userEvent.setup();
  const { fake, onDeleted } = setup({
    "GET /me/api/credential?applicationId=11": { json: [5, 6] },
    "DELETE /me/api/application/11": { json: null },
  });
  const tag = await screen.findByRole("article", { name: "certbot-web" });
  await user.click(within(tag).getByRole("button", { name: "Delete at OVH" }));
  const dialog = screen.getByRole("dialog");
  expect(await within(dialog).findByText("2 API accesses depend on it.")).toBeInTheDocument();
  expect(dialog).toHaveTextContent("every server using it stops working");
  await user.click(within(dialog).getByRole("button", { name: "Delete at OVH" }));
  await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
  expect(fake.requests.some((r) => r.method === "DELETE" && r.url.endsWith("/me/api/application/11"))).toBe(true);
  expect(loadKeyring().map((entry) => entry.applicationKey)).toEqual(["SESSAK", "OLDAK"]);
});

test("the deletion stays possible when the dependent accesses cannot be counted", async () => {
  const user = userEvent.setup();
  setup({ "GET /me/api/credential?applicationId=11": { status: 500, json: { message: "boom" } } });
  const tag = await screen.findByRole("article", { name: "certbot-web" });
  await user.click(within(tag).getByRole("button", { name: "Delete at OVH" }));
  const dialog = screen.getByRole("dialog");
  expect(await within(dialog).findByText("The accesses that depend on it could not be counted.")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Delete at OVH" })).toBeEnabled();
});

test("adding a known key without a label keeps its label", async () => {
  const user = userEvent.setup();
  setup();
  await user.click(await screen.findByRole("button", { name: "Add an application" }));
  const dialog = screen.getByRole("dialog");
  await user.type(within(dialog).getByLabelText("Application Key"), "WEBAK");
  await user.type(within(dialog).getByLabelText("Application Secret"), "NEW");
  await user.click(within(dialog).getByRole("button", { name: "Save" }));
  expect(loadKeyring()).toContainEqual({ ...webEntry, applicationSecret: "NEW" });
});

test("forgets a keyring entry only", async () => {
  vi.spyOn(globalThis, "confirm").mockReturnValue(true);
  const user = userEvent.setup();
  const { fake } = setup();
  const tag = await screen.findByRole("article", { name: "old" });
  await user.click(within(tag).getByRole("button", { name: "Forget" }));
  expect(loadKeyring().map((entry) => entry.applicationKey)).toEqual(["SESSAK", "WEBAK"]);
  expect(fake.requests.some((r) => r.method === "DELETE")).toBe(false);
  await waitFor(() => expect(screen.queryByRole("article", { name: "old" })).toBeNull());
});

test("a session opened before application management shows a notice and the keyring", async () => {
  setup({ "GET /me/api/application": { status: 403, json: { message: "This call has not been granted" } } });
  expect(await screen.findByText(/opened before application management existed/)).toBeInTheDocument();
  expect(screen.getByRole("article", { name: "old" })).toBeInTheDocument();
});

test("an invalid admin key ends the session", async () => {
  const { onSessionLost } = setup({
    "GET /me/api/application": { status: 403, json: { message: "This credential is not valid" } },
  });
  await waitFor(() => expect(onSessionLost).toHaveBeenCalledOnce());
});

test("keys made of spaces cannot be saved", async () => {
  const user = userEvent.setup();
  setup();
  await user.click(await screen.findByRole("button", { name: "Add an application" }));
  const dialog = screen.getByRole("dialog");
  await user.type(within(dialog).getByLabelText("Application Key"), "   ");
  await user.type(within(dialog).getByLabelText("Application Secret"), "AS");
  expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

  const tag = screen.getByRole("article", { name: "certbot-db" });
  await user.click(within(tag).getByRole("button", { name: "Add the secret" }));
  await user.type(within(tag).getByLabelText("Application Secret"), "  ");
  expect(within(tag).getByRole("button", { name: "Save" })).toBeDisabled();
});
