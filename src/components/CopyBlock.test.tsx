import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

import i18n from "../i18n";
import { CopyBlock } from "./CopyBlock";

beforeEach(async () => {
  await i18n.changeLanguage("en");
});

test("copies the text", async () => {
  const user = userEvent.setup();
  render(<CopyBlock text="secret text" testId="block" />);
  await user.click(screen.getByRole("button", { name: "Copy" }));
  expect(await navigator.clipboard.readText()).toBe("secret text");
  expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
});

test("selects the text when the clipboard is unavailable", async () => {
  const user = userEvent.setup();
  render(<CopyBlock text="secret text" testId="block" />);
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("denied"));
  await user.click(screen.getByRole("button", { name: "Copy" }));
  expect(await screen.findByText(/press Ctrl\+C/)).toBeInTheDocument();
  expect(globalThis.getSelection()?.toString()).toBe("secret text");
});

test("offers a download when named", async () => {
  const createObjectURL = vi.fn(() => "blob:fake");
  const revokeObjectURL = vi.fn();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  const user = userEvent.setup();
  render(<CopyBlock text="content" downloadName="ovh.ini" testId="block" />);
  await user.click(screen.getByRole("button", { name: "Download ovh.ini" }));
  expect(createObjectURL).toHaveBeenCalledOnce();
  expect(click).toHaveBeenCalledOnce();
  // Revoked only after the browser had time to start the download.
  expect(revokeObjectURL).not.toHaveBeenCalled();
  await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:fake"));
});
