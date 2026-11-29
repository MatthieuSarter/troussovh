import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { AccessView } from "../core/accesses";
import { formatDate } from "./format-date";
import { formatRules } from "./format-rules";

export interface AccessTagProps {
  access: AccessView;
  onRevoke: () => void;
}

/** One access, drawn as a key tag: what it opens, from where, when it was used, and its details on demand. */
export function AccessTag({ access, onRevoke }: Readonly<AccessTagProps>) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const language = i18n.resolvedLanguage ?? "en";
  const title = access.domains?.join(", ") ?? t("list.otherRights");
  const detailsId = `access-${access.id}-details`;

  return (
    <article className="tag" aria-label={title}>
      <h3>
        {title}
        {access.isCurrentSession && <span className="badge">{t("list.thisSession")}</span>}
      </h3>
      <div className="meta">
        <div>
          <span className={access.status === "validated" ? "status-validated" : "status-other"}>
            ● {t(`list.status.${access.status}`)}
          </span>{" "}
          · #{access.id}
        </div>
        <div>
          {access.allowedIps.length > 0 ? t("list.ips", { ips: access.allowedIps.join(", ") }) : t("list.allIps")}
        </div>
        <div>
          {access.lastUse === null
            ? t("list.neverUsed")
            : t("list.lastUse", { date: formatDate(access.lastUse, language) })}
        </div>
        <div>
          {access.expiration === null
            ? t("list.neverExpires")
            : t("list.expires", { date: formatDate(access.expiration, language) })}
        </div>
      </div>
      {expanded && (
        <div className="meta" id={detailsId}>
          <div>{t("list.created", { date: formatDate(access.creation, language) })}</div>
          <div>
            {access.applicationName === null
              ? t("list.unknownApplication")
              : t("list.application", { name: access.applicationName, key: access.applicationKey })}
          </div>
          <div>{t("list.rules")}</div>
          <pre className="rules">{formatRules(access.rules)}</pre>
        </div>
      )}
      <div className="actions">
        <button
          type="button"
          className="btn"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? t("list.hideDetails") : t("list.details")}
        </button>
        {!access.isCurrentSession && (
          <button type="button" className="btn danger" onClick={onRevoke}>
            {t("list.revoke")}
          </button>
        )}
      </div>
    </article>
  );
}
