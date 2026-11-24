import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { waitForValidation } from "../api/poll";
import { renderCertbotCommand, renderOvhIni } from "../core/certbot";
import { parseAllowedIps } from "../core/ips";
import { certbotRules } from "../core/rules";
import type { AdminSession } from "../session";
import { CopyBlock } from "./CopyBlock";
import { describeError, isSessionLost } from "./describe-error";
import { formatRules } from "./format-rules";

export interface CreateAccessProps {
  session: AdminSession;
  openUrl: (url: string) => void;
  /** The access was created and its credentials handed over. */
  onDone: () => void;
  onCancel: () => void;
  /** Called when the admin key stops being accepted (expired, revoked elsewhere). */
  onSessionLost: () => void;
  /** Validation polling interval (tests shorten it). */
  pollIntervalMs?: number;
}

interface Created {
  credentialId: number;
  applicationKey: string;
  applicationSecret: string;
  consumerKey: string;
  domains: string[];
}

type Phase =
  | { name: "form" }
  | { name: "waiting"; validationUrl: string }
  | { name: "failed"; error: unknown }
  | { name: "done"; created: Created };

const CREDENTIALS_PATH = "/etc/letsencrypt/ovh.ini";

/** Dialog creating a certbot access: pick domains and options, validate the key at OVH, copy `ovh.ini`. */
export function CreateAccess({ session, openUrl, onDone, onCancel, onSessionLost, pollIntervalMs }: CreateAccessProps) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [zones, setZones] = useState<string[] | null>(null);
  const [zonesError, setZonesError] = useState<unknown>(null);
  const [domains, setDomains] = useState<string[]>([]);
  const [ipsInput, setIpsInput] = useState("");
  const [otherApp, setOtherApp] = useState(false);
  const [otherKey, setOtherKey] = useState("");
  const [otherSecret, setOtherSecret] = useState("");
  const [phase, setPhase] = useState<Phase>({ name: "form" });
  const { client } = session;
  // Read through a ref so a new callback from the parent does not reload the zones.
  const onSessionLostRef = useRef(onSessionLost);
  useEffect(() => {
    onSessionLostRef.current = onSessionLost;
  });

  useEffect(() => {
    dialog.current?.showModal();
    return () => abort.current?.abort();
  }, []);

  useEffect(() => {
    let current = true;
    client.listZones().then(
      (names) => current && setZones(names.toSorted()),
      (error: unknown) => {
        if (!current) {
          return;
        }
        if (isSessionLost(error)) {
          onSessionLostRef.current();
        } else {
          setZonesError(error);
        }
      },
    );
    return () => {
      current = false;
    };
  }, [client]);

  const ips = parseAllowedIps(ipsInput);
  const rules = certbotRules(domains);
  const canSubmit =
    domains.length > 0 && ips.ok && (!otherApp || (otherKey.trim() !== "" && otherSecret.trim() !== ""));

  function toggle(zone: string) {
    setDomains((selected) =>
      selected.includes(zone) ? selected.filter((item) => item !== zone) : [...selected, zone],
    );
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    const applicationKey = otherApp ? otherKey.trim() : client.applicationKey;
    const applicationSecret = otherApp ? otherSecret.trim() : client.applicationSecret;
    try {
      const requester = client.withApplication(applicationKey, applicationSecret);
      const request = await requester.requestCredential(rules, ips.ips);
      openUrl(request.validationUrl);
      setPhase({ name: "waiting", validationUrl: request.validationUrl });
      const credential = await waitForValidation(requester.withConsumerKey(request.consumerKey), {
        signal: controller.signal,
        ...(pollIntervalMs === undefined ? {} : { intervalMs: pollIntervalMs }),
      });
      setPhase({
        name: "done",
        created: {
          credentialId: credential.credentialId,
          applicationKey,
          applicationSecret,
          consumerKey: request.consumerKey,
          domains,
        },
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        setPhase({ name: "failed", error });
      }
    }
  }

  function backToForm() {
    abort.current?.abort();
    setPhase({ name: "form" });
  }

  function close() {
    abort.current?.abort();
    if (phase.name === "done") {
      onDone();
    } else {
      onCancel();
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="create-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      {phase.name === "form" && (
        <form onSubmit={(event) => void create(event)}>
          <div className="step">{t("create.step")}</div>
          <h2 id="create-title">{t("create.title")}</h2>
          {zonesError !== null && (
            <p className="error" role="alert">
              {describeError(zonesError, t)}
            </p>
          )}
          {zones === null && zonesError === null && <span className="spinner" aria-hidden="true" />}
          {zones?.length === 0 && <p>{t("create.noZones")}</p>}
          <div className="toggles">
            {zones?.map((zone) => (
              <button
                key={zone}
                type="button"
                className="toggle"
                aria-pressed={domains.includes(zone)}
                onClick={() => toggle(zone)}
              >
                {zone}
              </button>
            ))}
          </div>
          <p className="hint">{t("create.zonesHint")}</p>

          <label htmlFor="allowed-ips">{t("create.ips")}</label>
          <input
            id="allowed-ips"
            type="text"
            spellCheck={false}
            autoComplete="off"
            value={ipsInput}
            aria-describedby="allowed-ips-hint"
            aria-invalid={!ips.ok}
            onChange={(event) => setIpsInput(event.target.value)}
          />
          <p className="hint" id="allowed-ips-hint">
            {t("create.ipsHint")}
          </p>
          {!ips.ok && <p className="error">{t("create.ipsInvalid", { entries: ips.invalid.join(", ") })}</p>}

          <fieldset className="plain">
            <legend>{t("create.application")}</legend>
            <label className="check">
              <input type="radio" name="application" checked={!otherApp} onChange={() => setOtherApp(false)} />
              {t("create.ownApplication")}
            </label>
            <label className="check">
              <input type="radio" name="application" checked={otherApp} onChange={() => setOtherApp(true)} />
              {t("create.otherApplication")}
            </label>
          </fieldset>
          {otherApp && (
            <>
              <label htmlFor="other-key">{t("session.applicationKey")}</label>
              <input
                id="other-key"
                type="text"
                spellCheck={false}
                autoComplete="off"
                value={otherKey}
                onChange={(event) => setOtherKey(event.target.value)}
              />
              <label htmlFor="other-secret">{t("session.applicationSecret")}</label>
              <input
                id="other-secret"
                type="password"
                autoComplete="off"
                value={otherSecret}
                onChange={(event) => setOtherSecret(event.target.value)}
              />
            </>
          )}

          {domains.length > 0 && (
            <>
              <label>{t("create.rules")}</label>
              <pre className="rules" data-testid="rules-preview">
                {formatRules(rules)}
              </pre>
            </>
          )}
          <div className="actions">
            <button type="submit" className="btn primary" disabled={!canSubmit}>
              {t("create.submit")}
            </button>
            <button type="button" className="btn" onClick={close}>
              {t("create.cancel")}
            </button>
          </div>
        </form>
      )}

      {phase.name === "waiting" && (
        <div>
          <div className="step">{t("create.waitingStep")}</div>
          <h2 id="create-title">{t("create.waitingTitle")}</h2>
          <p className="warn">{t("create.unlimited")}</p>
          <p>
            <output>
              <span className="spinner" aria-hidden="true" />
              {t("create.waiting")}
            </output>
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => openUrl(phase.validationUrl)}>
              {t("create.reopen")}
            </button>
            <button type="button" className="btn" onClick={backToForm}>
              {t("create.backToForm")}
            </button>
          </div>
        </div>
      )}

      {phase.name === "failed" && (
        <div>
          <div className="step">{t("create.waitingStep")}</div>
          <h2 id="create-title">{t("create.waitingTitle")}</h2>
          <p className="error" role="alert">
            {describeError(phase.error, t)}
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={backToForm}>
              {t("create.backToForm")}
            </button>
          </div>
        </div>
      )}

      {phase.name === "done" && (
        <div>
          <div className="step">{t("create.resultStep")}</div>
          <h2 id="create-title">{t("create.resultTitle", { id: phase.created.credentialId })}</h2>
          <p className="warn">{t("create.keyWarning")}</p>
          <p>{t("create.iniFile", { path: CREDENTIALS_PATH })}</p>
          <CopyBlock
            testId="ovh-ini"
            downloadName="ovh.ini"
            text={renderOvhIni({
              endpoint: client.region.certbotEndpoint,
              applicationKey: phase.created.applicationKey,
              applicationSecret: phase.created.applicationSecret,
              consumerKey: phase.created.consumerKey,
            })}
          />
          <p>{t("create.command")}</p>
          <CopyBlock testId="certbot-command" text={renderCertbotCommand(phase.created.domains, CREDENTIALS_PATH)} />
          <div className="actions">
            <button type="button" className="btn primary" onClick={close}>
              {t("create.close")}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
