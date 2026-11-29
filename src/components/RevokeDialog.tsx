import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import type { AccessView } from "../core/accesses";

export interface RevokeDialogProps {
  access: AccessView;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Modal confirmation before revoking an access, which cannot be undone. */
export function RevokeDialog({ access, onConfirm, onCancel }: Readonly<RevokeDialogProps>) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const target = access.domains?.join(", ") ?? t("list.otherRights");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="revoke-title" onCancel={onCancel}>
      <h2 id="revoke-title">{t("revoke.title")}</h2>
      <p>{t("revoke.message", { id: access.id, target })}</p>
      <div className="actions">
        <button type="button" className="btn danger" onClick={onConfirm}>
          {t("revoke.confirm")}
        </button>
        <button type="button" className="btn" onClick={onCancel} autoFocus>
          {t("revoke.cancel")}
        </button>
      </div>
    </dialog>
  );
}
