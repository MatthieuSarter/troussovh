import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { OvhClient } from "./api/client";
import { AccessList } from "./components/AccessList";
import { ApplicationList } from "./components/ApplicationList";
import { CreateAccess } from "./components/CreateAccess";
import { isSessionLost } from "./components/describe-error";
import { Header } from "./components/Header";
import { SessionScreen } from "./components/SessionScreen";
import { REGIONS, type RegionId } from "./core/regions";
import type { AdminSession } from "./session";
import {
  migrateLegacyApp,
  clearAdminKey,
  clearApp,
  loadAdminKey,
  loadApp,
  loadRegion,
  saveRegion,
  type StoredApp,
} from "./storage";

export interface AppProps {
  fetchFn?: typeof fetch;
  openUrl?: (url: string) => void;
}

function openInNewTab(url: string): void {
  globalThis.open(url, "_blank", "noopener");
}

/** The admin key and application keys of a session to resume after a reload, if any. */
function pendingRestore(): (StoredApp & { consumerKey: string }) | null {
  const consumerKey = loadAdminKey();
  // The tab's own copy of the keys the session was opened with (another tab may have changed the keyring since).
  const app = loadApp("session");
  return consumerKey === null || app === null ? null : { ...app, consumerKey };
}

const defaultFetch: typeof fetch = (input, init) => globalThis.fetch(input, init);

/** Forget the admin session of this tab (its key, and the application keys kept for this tab only). */
function forgetSession(): void {
  clearAdminKey();
  clearApp("session");
}

/** Application root: the session screen until an admin session is open, then the access screens. */
export function App({ fetchFn = defaultFetch, openUrl = openInNewTab }: Readonly<AppProps>) {
  const { t } = useTranslation();
  const [regionId, setRegionId] = useState<RegionId>(() => {
    // The single application remembered by earlier versions joins the keyring before anything reads it.
    migrateLegacyApp(loadRegion());
    return loadRegion();
  });
  const [session, setSession] = useState<AdminSession | null>(null);
  const [pending] = useState(pendingRestore);
  const [restoring, setRestoring] = useState(pending !== null);
  const [notice, setNotice] = useState<"expired" | undefined>();
  const [creating, setCreating] = useState(false);
  const [validating, setValidating] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const [tab, setTab] = useState<"accesses" | "applications">("accesses");
  const [accessCount, setAccessCount] = useState<number | null>(null);
  const [applicationCount, setApplicationCount] = useState<number | null>(null);
  const region = REGIONS[regionId];

  // Resume the session of this tab after a reload, if its key is still valid. Runs once: the region can only change
  // while no session is open.
  useEffect(() => {
    if (pending === null) {
      return;
    }
    const client = new OvhClient({ region: REGIONS[loadRegion()], ...pending, fetchFn });
    client
      .currentCredential()
      .then((credential) => setSession({ client, credential }))
      .catch((error: unknown) => {
        // Only a rejected key ends the session; an unreachable API (e.g. offline) keeps it for the next reload.
        if (isSessionLost(error)) {
          forgetSession();
          setNotice("expired");
        }
      })
      .finally(() => setRestoring(false));
  }, [pending, fetchFn]);

  function changeRegion(id: RegionId) {
    saveRegion(id);
    setRegionId(id);
  }

  function sessionLost() {
    forgetSession();
    setCreating(false);
    setSession(null);
    setNotice("expired");
  }

  async function closeSession() {
    if (session !== null) {
      await session.client.deleteCredential(session.credential.credentialId).catch(() => undefined);
    }
    forgetSession();
    setSession(null);
    setNotice(undefined);
  }

  /** A tab's name, with its count once its list is loaded. */
  function tabLabel(key: "tabs.accesses" | "tabs.applications", count: number | null): string {
    return count === null ? t(key) : t("tabs.counted", { name: t(key), count });
  }

  let content = null;
  if (!restoring && session === null) {
    const noticeProps = notice === undefined ? {} : { notice };
    content = (
      <SessionScreen
        region={region}
        fetchFn={fetchFn}
        openUrl={openUrl}
        {...noticeProps}
        onWaitingChange={setValidating}
        onOpened={(opened) => {
          setNotice(undefined);
          // A new session starts uncounted: the previous session's counts would be stale.
          setAccessCount(null);
          setApplicationCount(null);
          setSession(opened);
        }}
      />
    );
  } else if (session !== null) {
    content = (
      <>
        <nav className="tabs" aria-label={t("tabs.label")}>
          <button type="button" aria-pressed={tab === "accesses"} onClick={() => setTab("accesses")}>
            {tabLabel("tabs.accesses", accessCount)}
          </button>
          <button type="button" aria-pressed={tab === "applications"} onClick={() => setTab("applications")}>
            {tabLabel("tabs.applications", applicationCount)}
          </button>
        </nav>
        {/* Both stay mounted so both counts are right from the start. */}
        <div hidden={tab !== "accesses"}>
          <AccessList
            session={session}
            onSessionLost={sessionLost}
            onCreate={() => setCreating(true)}
            refreshToken={refreshToken}
            onCount={setAccessCount}
          />
        </div>
        <div hidden={tab !== "applications"}>
          <ApplicationList
            session={session}
            onSessionLost={sessionLost}
            onDeleted={() => setRefreshToken((token) => token + 1)}
            onCount={setApplicationCount}
          />
        </div>
        {creating && (
          <CreateAccess
            session={session}
            openUrl={openUrl}
            onDone={() => {
              setCreating(false);
              setRefreshToken((token) => token + 1);
            }}
            onCancel={() => setCreating(false)}
            onSessionLost={sessionLost}
          />
        )}
      </>
    );
  }

  return (
    <div className="app">
      <Header
        region={regionId}
        onRegionChange={changeRegion}
        session={session}
        onCloseSession={() => void closeSession()}
        regionLocked={validating}
      />
      <main>{content}</main>
    </div>
  );
}
