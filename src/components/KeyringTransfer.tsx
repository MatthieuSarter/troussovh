import { useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";

import { buildExport, mergeImported, parseImport, type ImportError } from "../core/keyring";
import { loadKeyring, saveKeyring } from "../storage";
import { downloadText } from "./download";

export interface KeyringTransferProps {
  /** Called after an import changed the keyring. */
  onChanged: () => void;
}

type Outcome = { ok: true; added: number; updated: number } | { ok: false; error: ImportError };

const EXPORT_NAME = "troussovh-apps.json";

/** Download the whole keyring (every region) as a JSON file. */
function exportKeyring(): void {
  downloadText(buildExport(loadKeyring(), new Date().toISOString()), EXPORT_NAME, "application/json");
}

/** Export the keyring to a JSON file, or merge one into it: the backup / restore of the stored applications. */
export function KeyringTransfer({ onChanged }: Readonly<KeyringTransferProps>) {
  const { t } = useTranslation();
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function importKeyring(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (file === undefined) {
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      // The file was moved or deleted after it was picked, or the browser denied reading it.
      setOutcome({ ok: false, error: { kind: "unreadable" } });
      return;
    }
    const parsed = parseImport(text);
    if (!parsed.ok) {
      setOutcome(parsed);
      return;
    }
    const merged = mergeImported(loadKeyring(), parsed.entries);
    saveKeyring(merged.entries);
    setOutcome({ ok: true, added: merged.added, updated: merged.updated });
    onChanged();
  }

  function describe(error: ImportError): string {
    switch (error.kind) {
      case "version":
        return t("keyring.importErrors.version", { version: String(error.version) });
      case "entry":
        return t("keyring.importErrors.entry", { number: error.index + 1 });
      default:
        return t(`keyring.importErrors.${error.kind}`);
    }
  }

  return (
    <div className="transfer">
      <div className="actions">
        <button type="button" className="btn" onClick={exportKeyring}>
          {t("keyring.export")}
        </button>
        <label className="btn file-button">
          {t("keyring.import")}
          <input
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            onChange={(event) => void importKeyring(event)}
          />
        </label>
      </div>
      <p className="hint">{t("keyring.exportHint")}</p>
      {outcome?.ok === true && (
        <p>
          <output>
            {t("keyring.imported", {
              added: t("keyring.importedAdded", { count: outcome.added }),
              updated: t("keyring.importedUpdated", { count: outcome.updated }),
            })}
          </output>
        </p>
      )}
      {outcome?.ok === false && (
        <p className="error" role="alert">
          {describe(outcome.error)}
        </p>
      )}
    </div>
  );
}
