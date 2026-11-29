import { useTranslation } from "react-i18next";

import { REGIONS, type RegionId } from "../core/regions";
import { LANGUAGES } from "../i18n";
import type { AdminSession } from "../session";
import { useTheme, type ThemeChoice } from "../theme";
import { formatDate } from "./format-date";

const LANGUAGE_NAMES: Record<(typeof LANGUAGES)[number], string> = { en: "English", fr: "Français", es: "Español" };
const THEMES: readonly ThemeChoice[] = ["light", "dark", "auto"];

export interface HeaderProps {
  region: RegionId;
  onRegionChange: (id: RegionId) => void;
  session: AdminSession | null;
  onCloseSession: () => void;
  /** Lock the region while an admin key awaits validation. */
  regionLocked?: boolean;
}

/** Logo, region / language / theme selectors and, while a session is open, its validity and close button. */
export function Header({
  region,
  onRegionChange,
  session,
  onCloseSession,
  regionLocked = false,
}: Readonly<HeaderProps>) {
  const { t, i18n } = useTranslation();
  const { choice, setChoice } = useTheme();
  const language = i18n.resolvedLanguage ?? "en";
  const expiration = session?.credential.expiration ?? null;

  return (
    <>
      <header className="header">
        <div>
          <h1 className="logo">
            Trouss<b>OVH</b>
          </h1>
          <p className="unofficial">{t("header.unofficial")}</p>
        </div>
        <div className="tools">
          <label className="visually-hidden" htmlFor="region">
            {t("header.region")}
          </label>
          <select
            id="region"
            className="pill"
            value={region}
            disabled={session !== null || regionLocked}
            onChange={(event) => onRegionChange(event.target.value as RegionId)}
          >
            {Object.values(REGIONS).map((item) => (
              <option key={item.id} value={item.id}>
                {t(`header.regions.${item.id}`)}
              </option>
            ))}
          </select>
          <label className="visually-hidden" htmlFor="language">
            {t("header.language")}
          </label>
          <select
            id="language"
            className="pill"
            value={language}
            onChange={(event) => void i18n.changeLanguage(event.target.value)}
          >
            {LANGUAGES.map((item) => (
              <option key={item} value={item} lang={item}>
                {LANGUAGE_NAMES[item]}
              </option>
            ))}
          </select>
          <label className="visually-hidden" htmlFor="theme">
            {t("header.theme")}
          </label>
          <select
            id="theme"
            className="pill"
            value={choice}
            onChange={(event) => setChoice(event.target.value as ThemeChoice)}
          >
            {THEMES.map((item) => (
              <option key={item} value={item}>
                {t(`header.themes.${item}`)}
              </option>
            ))}
          </select>
        </div>
      </header>
      {session !== null && (
        <div className="session-bar">
          <span>
            {expiration === null
              ? t("header.sessionOpen")
              : t("header.sessionUntil", { time: formatDate(expiration, language) })}
          </span>
          <button type="button" className="btn" onClick={onCloseSession}>
            {t("header.closeSession")}
          </button>
        </div>
      )}
    </>
  );
}
