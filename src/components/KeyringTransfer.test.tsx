import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

import i18n from "../i18n";
import { buildExport, parseImport, type KeyringEntry } from "../core/keyring";
import { loadKeyring, saveKeyring } from "../storage";
import { KeyringTransfer } from "./KeyringTransfer";

const web: KeyringEntry = { applicationKey: "WEBAK", applicationSecret: "WEBAS", label: "web", region: "eu" };
const other: KeyringEntry = { applicationKey: "OTHER", applicationSecret: "OS", label: "", region: "ca" };

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage("en");
});

function file(text: string): File {
  return new File([text], "troussovh-apps.json", { type: "application/json" });
}

test("imports a keyring file and reports the counts", async () => {
  saveKeyring([web]);
  const onChanged = vi.fn();
  const user = userEvent.setup();
  render(<KeyringTransfer onChanged={onChanged} />);
  const updated = { ...web, applicationSecret: "fresh" };
  await user.upload(screen.getByLabelText("Import a keyring (JSON)"), file(buildExport([updated, other], "t")));
  expect(await screen.findByText("1 added, 1 updated")).toBeInTheDocument();
  expect(loadKeyring()).toEqual([updated, other]);
  expect(onChanged).toHaveBeenCalledOnce();
});

test.each([
  ["{", "This file is not JSON."],
  ['{"format":"troussovh-apps","version":2,"apps":[]}', "Unsupported keyring version: 2."],
  [JSON.stringify({ format: "troussovh-apps", version: 1, apps: [{ applicationKey: "x" }] }), "Entry 1 is invalid."],
])("rejects an invalid file without changing the keyring", async (text, message) => {
  saveKeyring([web]);
  const onChanged = vi.fn();
  const user = userEvent.setup();
  render(<KeyringTransfer onChanged={onChanged} />);
  await user.upload(screen.getByLabelText("Import a keyring (JSON)"), file(text));
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(loadKeyring()).toEqual([web]);
  expect(onChanged).not.toHaveBeenCalled();
});

test("reports a file that cannot be read", async () => {
  const user = userEvent.setup();
  render(<KeyringTransfer onChanged={vi.fn()} />);
  const broken = file("{}");
  broken.text = () => Promise.reject(new Error("gone"));
  await user.upload(screen.getByLabelText("Import a keyring (JSON)"), broken);
  expect(await screen.findByRole("alert")).toHaveTextContent("This file could not be read.");
});

test("exports the whole keyring", async () => {
  saveKeyring([web, other]);
  let blob: Blob | undefined;
  const createObjectURL = vi.fn((value: Blob) => {
    blob = value;
    return "blob:fake";
  });
  Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  const user = userEvent.setup();
  render(<KeyringTransfer onChanged={vi.fn()} />);
  expect(screen.getByText(/Application Secrets in clear/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Export the keyring" }));
  expect(click).toHaveBeenCalledOnce();
  await waitFor(() => expect(blob).toBeDefined());
  expect(parseImport(await (blob as Blob).text())).toEqual({ ok: true, entries: [web, other] });
});
