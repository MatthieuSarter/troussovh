import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { waitForNewCredential, waitForValidation } from "../api/poll";
import { isRequestedCredential } from "../core/accesses";
import { renderCertbotCommand, renderOvhIni } from "../core/certbot";
import { parseAllowedIps } from "../core/ips";
import { entriesForRegion, entryName } from "../core/keyring";
import { certbotRules } from "../core/rules";
import type { AdminSession } from "../session";
import { loadKeyring } from "../storage";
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

/** Value of the application select meaning "type the keys". */
const TYPED_KEYS = "typed";

/** Dialog creating a certbot access: pick domains and options, validate the key at OVH, copy `ovh.ini`. */
export function CreateAccess({
  session,
  openUrl,
  onDone,
  onCancel,
  onSessionLost,
  pollIntervalMs,
}: Readonly<CreateAccessProps>) {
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
  // Keyring entries of the session's region that can sign the new access, the session's own application aside.
  const [keyringChoices] = useState(() =>
    entriesForRegion(loadKeyring(), session.client.region.id).filter(
      (entry) => entry.applicationKey !== session.client.applicationKey,
    ),
  );
  const [otherChoice, setOtherChoice] = useState(keyringChoices[0]?.applicationKey ?? TYPED_KEYS);
  const keyringEntry = keyringChoices.find((entry) => entry.applicationKey === otherChoice) ?? null;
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
      (names) => current && setZones(names.toSorted((a, b) => a.localeCompare(b))),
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
  const otherReady = keyringEntry !== null || (otherKey.trim() !== "" && otherSecret.trim() !== "");
  const canSubmit = domains.length > 0 && ips.ok && (!otherApp || otherReady);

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
    let applicationKey = client.applicationKey;
    let applicationSecret = client.applicationSecret;
    if (otherApp) {
      applicationKey = keyringEntry?.applicationKey ?? otherKey.trim();
      applicationSecret = keyringEntry?.applicationSecret ?? otherSecret.trim();
    }
    try {
      const requester = client.withApplication(applicationKey, applicationSecret);
      // A key restricted to other IPs cannot be used from this browser, not even to read its own state: its
      // validation is then watched through the admin key, as a new credential showing up on the account.
      const knownIds = ips.ips.length > 0 ? new Set(await client.listCredentialIds()) : null;
      const request = await requester.requestCredential(rules, ips.ips);
      openUrl(request.validationUrl);
      setPhase({ name: "waiting", validationUrl: request.validationUrl });
      const waitOptions = {
        signal: controller.signal,
        ...(pollIntervalMs === undefined ? {} : { intervalMs: pollIntervalMs }),
      };
      const credential =
        knownIds === null
          ? await waitForValidation(requester.withConsumerKey(request.consumerKey), waitOptions)
          : await waitForNewCredential(client, {
              ...waitOptions,
              knownIds,
              matches: (candidate) => isRequestedCredential(candidate, rules, ips.ips),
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
              <label htmlFor="other-choice">{t("keyring.application")}</label>
              <select id="other-choice" value={otherChoice} onChange={(event) => setOtherChoice(event.target.value)}>
                {keyringChoices.map((entry) => (
                  <option key={entry.applicationKey} value={entry.applicationKey}>
                    {entryName(entry)}
                  </option>
                ))}
                <option value={TYPED_KEYS}>{t("create.typeKeys")}</option>
              </select>
            </>
          )}
          {otherApp && keyringEntry === null && (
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
