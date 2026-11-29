import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { OvhApiError } from "../api/client";
import { mapWithLimit } from "../api/map-with-limit";
import {
  applicationViews,
  entryName,
  rememberEntry,
  removeEntry,
  type ApplicationView,
  type KeyringEntry,
} from "../core/keyring";
import type { Application } from "../core/types";
import type { AdminSession } from "../session";
import { loadKeyring, saveKeyring } from "../storage";
import { AddApplication } from "./AddApplication";
import { ApplicationTag } from "./ApplicationTag";
import { DeleteApplicationDialog } from "./DeleteApplicationDialog";
import { describeError, isSessionLost } from "./describe-error";
import { KeyringTransfer } from "./KeyringTransfer";

export interface ApplicationListProps {
  session: AdminSession;
  /** Called when the admin key stops being accepted (expired, revoked elsewhere). */
  onSessionLost: () => void;
  /** Called after an application was deleted at OVH (its accesses are gone too). */
  onDeleted: () => void;
  /** Told how many applications the tab shows. */
  onCount: (count: number) => void;
}

/** Concurrent detail requests: enough to be quick, few enough not to hammer the API. */
const MAX_IN_FLIGHT = 5;

async function loadApplications(session: AdminSession): Promise<Application[]> {
  const ids = await session.client.listApplicationIds();
  const apps = await mapWithLimit(ids, MAX_IN_FLIGHT, async (id) => {
    try {
      return await session.client.getApplication(id);
    } catch (error) {
      // Deleted since the id list was read: nothing left to show.
      if (error instanceof OvhApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  });
  return apps.filter((app) => app !== null);
}

/** What the OVH part of the tab could load. */
type OvhState =
  | { name: "loading" }
  | { name: "loaded"; apps: Application[] }
  | { name: "outdated" }
  | { name: "failed"; error: unknown };

type Deleting = ApplicationView & { applicationId: number };

/** The account's applications merged with the keyring, with add / delete / forget and the keyring transfer. */
export function ApplicationList({ session, onSessionLost, onDeleted, onCount }: Readonly<ApplicationListProps>) {
  const { t } = useTranslation();
  const [ovh, setOvh] = useState<OvhState>({ name: "loading" });
  const [keyring, setKeyring] = useState<KeyringEntry[]>(loadKeyring);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Deleting | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const region = session.client.region;
  // Read through refs so new callbacks from the parent do not reload the list.
  const onSessionLostRef = useRef(onSessionLost);
  const onCountRef = useRef(onCount);
  useEffect(() => {
    onSessionLostRef.current = onSessionLost;
    onCountRef.current = onCount;
  });

  useEffect(() => {
    let current = true;
    loadApplications(session).then(
      (apps) => current && setOvh({ name: "loaded", apps }),
      (error: unknown) => {
        if (!current) {
          return;
        }
        if (isSessionLost(error)) {
          onSessionLostRef.current();
        } else if (error instanceof OvhApiError && error.kind === "notGranted") {
          // An admin key validated before application management existed lacks the new rights.
          setOvh({ name: "outdated" });
        } else {
          setOvh({ name: "failed", error });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [session, reload]);

  const ovhApps = ovh.name === "loaded" ? ovh.apps : [];
  const views = applicationViews(ovhApps, keyring, region.id, session.client.applicationKey);

  useEffect(() => {
    if (ovh.name !== "loading") {
      onCountRef.current(views.length);
    }
  }, [ovh.name, views.length]);

  function store(entries: KeyringEntry[]) {
    saveKeyring(entries);
    setKeyring(entries);
  }

  function addSecret(application: ApplicationView, applicationSecret: string, label: string) {
    store(
      rememberEntry(loadKeyring(), {
        applicationKey: application.applicationKey,
        applicationSecret,
        label,
        region: region.id,
      }),
    );
  }

  function forget(application: ApplicationView) {
    const entry = application.entry;
    if (entry !== null && globalThis.confirm(t("keyring.forgetConfirm", { name: entryName(entry) }))) {
      store(removeEntry(loadKeyring(), entry.region, entry.applicationKey));
    }
  }

  async function deleteAtOvh(application: Deleting) {
    setDeleting(null);
    try {
      await session.client.deleteApplication(application.applicationId);
    } catch (error) {
      if (isSessionLost(error)) {
        onSessionLost();
      } else {
        setActionError(error);
      }
      return;
    }
    setActionError(null);
    store(removeEntry(loadKeyring(), region.id, application.applicationKey));
    setReload((count) => count + 1);
    onDeleted();
  }

  return (
    <section>
      <h2 className="visually-hidden">{t("apps.title", { count: views.length })}</h2>
      {ovh.name === "loading" && (
        <p>
          <output>
            <span className="spinner" aria-hidden="true" />
            {t("apps.loading")}
          </output>
        </p>
      )}
      {ovh.name === "outdated" && <p className="notice">{t("apps.outdated")}</p>}
      {ovh.name === "failed" && (
        <p className="error" role="alert">
          {describeError(ovh.error, t)}
        </p>
      )}
      {actionError !== null && (
        <p className="error" role="alert">
          {describeError(actionError, t)}
        </p>
      )}
      <div className="grid">
        {views.map((application) => (
          <ApplicationTag
            key={application.applicationKey}
            application={application}
            onAddSecret={(secret, label) => addSecret(application, secret, label)}
            onDelete={() =>
              application.applicationId !== null &&
              setDeleting({ ...application, applicationId: application.applicationId })
            }
            onForget={() => forget(application)}
          />
        ))}
        <button type="button" className="new-tag" onClick={() => setAdding(true)}>
          <span aria-hidden="true">＋ </span>
          {t("apps.add")}
        </button>
      </div>
      <KeyringTransfer onChanged={() => setKeyring(loadKeyring())} />
      {adding && (
        <AddApplication
          region={region}
          onSave={(entry) => {
            store(rememberEntry(loadKeyring(), entry));
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {deleting !== null && (
        <DeleteApplicationDialog
          session={session}
          application={deleting}
          onConfirm={() => void deleteAtOvh(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
