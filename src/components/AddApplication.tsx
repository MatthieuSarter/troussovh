import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { KeyringEntry } from "../core/keyring";
import type { Region } from "../core/regions";

export interface AddApplicationProps {
  region: Region;
  onSave: (entry: KeyringEntry) => void;
  onCancel: () => void;
}

/** Dialog adding an application to the keyring by its keys, with a link to create one at OVH. */
export function AddApplication({ region, onSave, onCancel }: Readonly<AddApplicationProps>) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [applicationKey, setApplicationKey] = useState("");
  const [applicationSecret, setApplicationSecret] = useState("");
  const [label, setLabel] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function save(event: FormEvent) {
    event.preventDefault();
    onSave({
      applicationKey: applicationKey.trim(),
      applicationSecret: applicationSecret.trim(),
      label: label.trim(),
      region: region.id,
    });
  }

  return (
    <dialog ref={dialog} aria-labelledby="add-app-title" onCancel={onCancel}>
      <form onSubmit={save}>
        <h2 id="add-app-title">{t("apps.addTitle")}</h2>
        <p>
          <a href={region.createAppUrl} target="_blank" rel="noopener noreferrer">
            {t("session.createApp")}
          </a>
        </p>
        <label htmlFor="add-app-key">{t("session.applicationKey")}</label>
        <input
          id="add-app-key"
          type="text"
          autoComplete="off"
          spellCheck={false}
          required
          value={applicationKey}
          onChange={(event) => setApplicationKey(event.target.value)}
        />
        <label htmlFor="add-app-secret">{t("session.applicationSecret")}</label>
        <input
          id="add-app-secret"
          type="password"
          autoComplete="off"
          required
          value={applicationSecret}
          onChange={(event) => setApplicationSecret(event.target.value)}
        />
        <label htmlFor="add-app-label">{t("keyring.label")}</label>
        <input
          id="add-app-label"
          type="text"
          autoComplete="off"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
        />
        <div className="actions">
          <button
            type="submit"
            className="btn primary"
            disabled={applicationKey.trim() === "" || applicationSecret.trim() === ""}
          >
            {t("apps.save")}
          </button>
          <button type="button" className="btn" onClick={onCancel}>
            {t("apps.cancel")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
