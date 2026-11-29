import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { ApplicationView } from "../core/keyring";

export interface ApplicationTagProps {
  application: ApplicationView;
  /** Store the secret of an application known only at OVH. */
  onAddSecret: (applicationSecret: string, label: string) => void;
  onDelete: () => void;
  onForget: () => void;
}

const SOURCE_KEYS = { both: "apps.sourceBoth", ovh: "apps.sourceOvh", keyring: "apps.sourceKeyring" } as const;

/** One application, drawn as a key tag: where it is known (OVH, keyring), its status and what can be done with it. */
export function ApplicationTag({ application, onAddSecret, onDelete, onForget }: Readonly<ApplicationTagProps>) {
  const { t } = useTranslation();
  const [addingSecret, setAddingSecret] = useState(false);
  const [secret, setSecret] = useState("");
  const [label, setLabel] = useState("");
  const idPrefix = `app-${application.applicationKey}`;

  function saveSecret(event: FormEvent) {
    event.preventDefault();
    onAddSecret(secret.trim(), label.trim());
    setAddingSecret(false);
  }

  return (
    <article className="tag" aria-label={application.title}>
      <h3>
        {application.title}
        {application.isSessionApp && <span className="badge">{t("list.thisSession")}</span>}
      </h3>
      <div className="meta">
        {application.status !== null && (
          <div>
            <span className={application.status === "active" ? "status-validated" : "status-other"}>
              ● {t(`apps.status.${application.status}`, { defaultValue: application.status })}
            </span>
          </div>
        )}
        <div>{t("apps.key", { key: application.applicationKey })}</div>
        <div>{t(SOURCE_KEYS[application.source])}</div>
      </div>
      {addingSecret && (
        <form onSubmit={saveSecret}>
          <label htmlFor={`${idPrefix}-secret`}>{t("session.applicationSecret")}</label>
          <input
            id={`${idPrefix}-secret`}
            type="password"
            autoComplete="off"
            required
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
          />
          <label htmlFor={`${idPrefix}-label`}>{t("keyring.label")}</label>
          <input
            id={`${idPrefix}-label`}
            type="text"
            autoComplete="off"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
          <div className="actions">
            <button type="submit" className="btn primary" disabled={secret.trim() === ""}>
              {t("apps.save")}
            </button>
            <button type="button" className="btn" onClick={() => setAddingSecret(false)}>
              {t("apps.cancel")}
            </button>
          </div>
        </form>
      )}
      <div className="actions">
        {application.source === "ovh" && !addingSecret && (
          <button type="button" className="btn" onClick={() => setAddingSecret(true)}>
            {t("apps.addSecret")}
          </button>
        )}
        {application.applicationId !== null && !application.isSessionApp && (
          <button type="button" className="btn danger" onClick={onDelete}>
            {t("apps.deleteAtOvh")}
          </button>
        )}
        {application.entry !== null && !application.isSessionApp && (
          <button type="button" className="btn" onClick={onForget}>
            {t("apps.forget")}
          </button>
        )}
      </div>
    </article>
  );
}
