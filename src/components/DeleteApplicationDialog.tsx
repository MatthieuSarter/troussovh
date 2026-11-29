import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ApplicationView } from "../core/keyring";
import type { AdminSession } from "../session";

export interface DeleteApplicationDialogProps {
  session: AdminSession;
  application: ApplicationView & { applicationId: number };
  onConfirm: () => void;
  onCancel: () => void;
}

/** Modal confirmation before deleting an application at OVH, with the number of accesses that will stop working. */
export function DeleteApplicationDialog({
  session,
  application,
  onConfirm,
  onCancel,
}: Readonly<DeleteApplicationDialogProps>) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  /** Null while counting, "unknown" when the count failed. */
  const [dependents, setDependents] = useState<number | "unknown" | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    let current = true;
    session.client.listCredentialIds(application.applicationId).then(
      (ids) => current && setDependents(ids.length),
      // The count is informative only: the deletion stays possible without it.
      () => current && setDependents("unknown"),
    );
    return () => {
      current = false;
    };
  }, [session, application.applicationId]);

  function describeDependents(): string {
    if (dependents === null) {
      return t("apps.counting");
    }
    return dependents === "unknown" ? t("apps.dependentsUnknown") : t("apps.dependents", { count: dependents });
  }

  return (
    <dialog ref={dialog} aria-labelledby="delete-app-title" onCancel={onCancel}>
      <h2 id="delete-app-title">{t("apps.deleteTitle")}</h2>
      <p>{t("apps.deleteMessage", { name: application.title })}</p>
      <p className="warn">{describeDependents()}</p>
      <div className="actions">
        <button type="button" className="btn danger" onClick={onConfirm}>
          {t("apps.deleteAtOvh")}
        </button>
        <button type="button" className="btn" onClick={onCancel} autoFocus>
          {t("apps.cancel")}
        </button>
      </div>
    </dialog>
  );
}
