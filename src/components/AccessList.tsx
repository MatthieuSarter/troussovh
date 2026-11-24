import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { OvhApiError } from "../api/client";
import { sortAccesses, toAccessView, type AccessView } from "../core/accesses";
import type { AdminSession } from "../session";
import { AccessTag } from "./AccessTag";
import { describeError, isSessionLost } from "./describe-error";
import { RevokeDialog } from "./RevokeDialog";

export interface AccessListProps {
  session: AdminSession;
  /** Called when the admin key stops being accepted (expired, revoked elsewhere). */
  onSessionLost: () => void;
  onCreate: () => void;
  /** Bump it to reload the list (e.g. after creating an access). */
  refreshToken: number;
}

/** Concurrent detail requests: enough to be quick, few enough not to hammer the API. */
const MAX_IN_FLIGHT = 5;

/** Apply `task` to every item with at most `limit` running at once, keeping the input order. */
async function mapWithLimit<T, R>(items: readonly T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = Array.from({ length: items.length });
  let next = 0;
  // Each worker takes the next item once its previous one is done.
  async function worker(): Promise<void> {
    if (next >= items.length) {
      return;
    }
    const index = next++;
    results[index] = await task(items[index] as T);
    return worker();
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function loadAccesses(session: AdminSession): Promise<AccessView[]> {
  const { client, credential } = session;
  const ids = await client.listCredentialIds();
  const views = await mapWithLimit(ids, MAX_IN_FLIGHT, async (id) => {
    try {
      const [details, application] = await Promise.all([client.getCredential(id), client.getCredentialApplication(id)]);
      return toAccessView(details, application, credential.credentialId);
    } catch (error) {
      // Revoked or purged since the id list was read: nothing left to show.
      if (error instanceof OvhApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  });
  return sortAccesses(views.filter((view) => view !== null));
}

type State = { name: "loading" } | { name: "loaded"; accesses: AccessView[] } | { name: "failed"; error: unknown };

/** The account's API accesses as a grid of key tags, ending with the "new access" tag. */
export function AccessList({ session, onSessionLost, onCreate, refreshToken }: AccessListProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ name: "loading" });
  const [revoking, setRevoking] = useState<AccessView | null>(null);
  const [revokeError, setRevokeError] = useState<unknown>(null);
  // Read through a ref so a new callback from the parent does not reload the list.
  const onSessionLostRef = useRef(onSessionLost);
  useEffect(() => {
    onSessionLostRef.current = onSessionLost;
  });

  useEffect(() => {
    let current = true;
    loadAccesses(session).then(
      (accesses) => current && setState({ name: "loaded", accesses }),
      (error: unknown) => {
        if (!current) {
          return;
        }
        if (isSessionLost(error)) {
          onSessionLostRef.current();
        } else {
          setState({ name: "failed", error });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [session, refreshToken]);

  async function revoke(access: AccessView) {
    setRevoking(null);
    try {
      await session.client.deleteCredential(access.id);
    } catch (error) {
      // Already revoked elsewhere (404): the outcome the user asked for, so carry on.
      if (!(error instanceof OvhApiError && error.status === 404)) {
        if (isSessionLost(error)) {
          onSessionLost();
        } else {
          setRevokeError(error);
        }
        return;
      }
    }
    setRevokeError(null);
    setState((previous) =>
      previous.name === "loaded"
        ? { name: "loaded", accesses: previous.accesses.filter((item) => item.id !== access.id) }
        : previous,
    );
  }

  if (state.name === "loading") {
    return (
      <p>
        <output>
          <span className="spinner" aria-hidden="true" />
          {t("list.loading")}
        </output>
      </p>
    );
  }
  if (state.name === "failed") {
    return (
      <p className="error" role="alert">
        {describeError(state.error, t)}
      </p>
    );
  }
  return (
    <section>
      <h2>{t("list.title", { count: state.accesses.length })}</h2>
      {revokeError !== null && (
        <p className="error" role="alert">
          {describeError(revokeError, t)}
        </p>
      )}
      <div className="grid">
        {state.accesses.map((access) => (
          <AccessTag key={access.id} access={access} onRevoke={() => setRevoking(access)} />
        ))}
        <button type="button" className="new-tag" onClick={onCreate}>
          <span aria-hidden="true">＋ </span>
          {t("list.newAccess")}
        </button>
      </div>
      {revoking !== null && (
        <RevokeDialog access={revoking} onConfirm={() => void revoke(revoking)} onCancel={() => setRevoking(null)} />
      )}
    </section>
  );
}
