import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { OvhClient } from "../api/client";
import { waitForValidation } from "../api/poll";
import type { Region } from "../core/regions";
import { ADMIN_RULES } from "../core/rules";
import type { AdminSession } from "../session";
import { clearApp, loadApp, saveAdminKey, saveApp } from "../storage";
import { describeError } from "./describe-error";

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

/** First screen: enter the application keys, then validate an admin consumer key on the OVH page. */
export function SessionScreen({
  region,
  fetchFn,
  openUrl,
  notice,
  onOpened,
  pollIntervalMs,
  onWaitingChange,
}: SessionScreenProps) {
  const { t } = useTranslation();
  const remembered = loadApp();
  const [applicationKey, setApplicationKey] = useState(remembered?.applicationKey ?? "");
  const [applicationSecret, setApplicationSecret] = useState(remembered?.applicationSecret ?? "");
  const [remember, setRemember] = useState(true);
  const [phase, setPhase] = useState<Phase>({ name: "form" });
  const abort = useRef<AbortController | null>(null);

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
    const app = { applicationKey: applicationKey.trim(), applicationSecret: applicationSecret.trim() };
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
      // remembered other ones.
      saveApp(app, "session");
      if (remember) {
        saveApp(app);
      } else {
        clearApp();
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
        <form onSubmit={(event) => void open(event)}>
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
          <label className="check">
            <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
            {t("session.remember")}
          </label>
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
