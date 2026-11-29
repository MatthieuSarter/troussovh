import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { OvhClient } from "../api/client";
import { waitForValidation } from "../api/poll";
import { entriesForRegion, entryName, rememberEntry, removeEntry, type KeyringEntry } from "../core/keyring";
import type { Region } from "../core/regions";
import { ADMIN_RULES } from "../core/rules";
import type { AdminSession } from "../session";
import { loadApp, loadKeyring, saveAdminKey, saveApp, saveKeyring } from "../storage";
import { describeError } from "./describe-error";
import { KeyringTransfer } from "./KeyringTransfer";

export interface SessionScreenProps {
  region: Region;
  fetchFn: typeof fetch;
  openUrl: (url: string) => void;
  /** Why the user is back here, if it is not the first visit. */
  notice?: "expired";
  onOpened: (session: AdminSession) => void;
  /** Validation polling interval (tests shorten it). */
  pollIntervalMs?: number;
  /** Told whether an admin key is awaiting validation (the region must not change meanwhile). */
  onWaitingChange?: (waiting: boolean) => void;
}

type Phase = { name: "form"; error?: string } | { name: "waiting"; validationUrl: string };

/** Value of the application select meaning "type new keys". */
const NEW_APPLICATION = "new";

/** The select's default: this tab's application, else the region's first keyring entry, else new keys. */
function defaultChoice(entries: readonly KeyringEntry[]): string {
  const tabApp = loadApp("session");
  if (tabApp !== null && entries.some((entry) => entry.applicationKey === tabApp.applicationKey)) {
    return tabApp.applicationKey;
  }
  return entries[0]?.applicationKey ?? NEW_APPLICATION;
}

/** First screen: pick an application from the keyring (or type new keys), then validate an admin key at OVH. */
export function SessionScreen({
  region,
  fetchFn,
  openUrl,
  notice,
  onOpened,
  pollIntervalMs,
  onWaitingChange,
}: Readonly<SessionScreenProps>) {
  const { t } = useTranslation();
  const [keyring, setKeyring] = useState<KeyringEntry[]>(loadKeyring);
  const entries = entriesForRegion(keyring, region.id);
  const [choice, setChoice] = useState(() => defaultChoice(entries));
  const [applicationKey, setApplicationKey] = useState("");
  const [applicationSecret, setApplicationSecret] = useState("");
  const [label, setLabel] = useState("");
  const [remember, setRemember] = useState(true);
  const [phase, setPhase] = useState<Phase>({ name: "form" });
  const abort = useRef<AbortController | null>(null);

  // A choice that no longer exists (region changed, entry forgotten, import) falls back to the default.
  const selected = entries.find((entry) => entry.applicationKey === choice) ?? null;
  const effectiveChoice = selected === null && choice !== NEW_APPLICATION ? defaultChoice(entries) : choice;
  const entry = entries.find((item) => item.applicationKey === effectiveChoice) ?? null;

  useEffect(() => () => abort.current?.abort(), []);

  const waiting = phase.name === "waiting";
  useEffect(() => {
    onWaitingChange?.(waiting);
    return () => onWaitingChange?.(false);
  }, [waiting, onWaitingChange]);

  async function open(event: FormEvent) {
    event.preventDefault();
    const controller = new AbortController();
    abort.current = controller;
    const app =
      entry === null
        ? { applicationKey: applicationKey.trim(), applicationSecret: applicationSecret.trim() }
        : { applicationKey: entry.applicationKey, applicationSecret: entry.applicationSecret };
    try {
      const client = new OvhClient({ region, ...app, fetchFn });
      const request = await client.requestCredential(ADMIN_RULES);
      openUrl(request.validationUrl);
      setPhase({ name: "waiting", validationUrl: request.validationUrl });
      const admin = client.withConsumerKey(request.consumerKey);
      const credential = await waitForValidation(admin, {
        signal: controller.signal,
        ...(pollIntervalMs === undefined ? {} : { intervalMs: pollIntervalMs }),
      });
      // Always kept for this tab, like the admin key: a reload resumes with these very keys, even if another tab
      // changed the keyring meanwhile.
      saveApp(app, "session");
      if (entry === null && remember) {
        saveKeyring(rememberEntry(loadKeyring(), { ...app, label: label.trim(), region: region.id }));
      }
      saveAdminKey(request.consumerKey);
      onOpened({ client: admin, credential });
    } catch (error) {
      if (!controller.signal.aborted) {
        setPhase({ name: "form", error: describeError(error, t) });
      }
    }
  }

  function cancel() {
    abort.current?.abort();
    setPhase({ name: "form" });
  }

  function forget() {
    if (entry === null || !globalThis.confirm(t("keyring.forgetConfirm", { name: entryName(entry) }))) {
      return;
    }
    const remaining = removeEntry(loadKeyring(), entry.region, entry.applicationKey);
    saveKeyring(remaining);
    setKeyring(remaining);
    setChoice(defaultChoice(entriesForRegion(remaining, region.id)));
  }

  return (
    <section className="panel">
      <div className="step">{t("session.step")}</div>
      <h2>{t("session.title")}</h2>
      {notice === "expired" && <p className="notice">{t("session.expiredNotice")}</p>}
      <p>
        {t("session.intro")}{" "}
        <a href={region.createAppUrl} target="_blank" rel="noopener noreferrer">
          {t("session.createApp")}
        </a>
      </p>
      {phase.name === "form" ? (
        <>
          <form onSubmit={(event) => void open(event)}>
            <label htmlFor="application-choice">{t("keyring.application")}</label>
            <select id="application-choice" value={effectiveChoice} onChange={(event) => setChoice(event.target.value)}>
              {entries.map((item) => (
                <option key={item.applicationKey} value={item.applicationKey}>
                  {entryName(item)}
                </option>
              ))}
              <option value={NEW_APPLICATION}>{t("keyring.newApplication")}</option>
            </select>
            {entry === null ? (
              <>
                <label htmlFor="application-key">{t("session.applicationKey")}</label>
                <input
                  id="application-key"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  value={applicationKey}
                  onChange={(event) => setApplicationKey(event.target.value)}
                />
                <label htmlFor="application-secret">{t("session.applicationSecret")}</label>
                <input
                  id="application-secret"
                  type="password"
                  autoComplete="off"
                  required
                  value={applicationSecret}
                  onChange={(event) => setApplicationSecret(event.target.value)}
                />
                <label htmlFor="application-label">{t("keyring.label")}</label>
                <input
                  id="application-label"
                  type="text"
                  autoComplete="off"
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                />
                <label className="check">
                  <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                  {t("session.remember")}
                </label>
              </>
            ) : (
              <div className="actions">
                <button type="button" className="btn danger" onClick={forget}>
                  {t("keyring.forget")}
                </button>
              </div>
            )}
            <p className="hint">{t("session.shortValidity")}</p>
            {phase.error !== undefined && (
              <p className="error" role="alert">
                {phase.error}
              </p>
            )}
            <div className="actions">
              <button type="submit" className="btn primary">
                {t("session.open")}
              </button>
            </div>
          </form>
          <KeyringTransfer onChanged={() => setKeyring(loadKeyring())} />
        </>
      ) : (
        <div>
          <p className="warn">{t("session.shortValidity")}</p>
          <p>
            <output>
              <span className="spinner" aria-hidden="true" />
              {t("session.waiting")}
            </output>
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => openUrl(phase.validationUrl)}>
              {t("session.reopen")}
            </button>
            <button type="button" className="btn" onClick={cancel}>
              {t("session.cancel")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
