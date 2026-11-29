/** Test helper: a scripted `fetch` that records every request and answers from a route table. */

export interface RecordedRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string;
}

/** A scripted answer: a JSON body with a status, or an error thrown by fetch (network failure). */
export type FakeAnswer = { status?: number; json: unknown } | { error: Error };

/** Maps "METHOD path" (path relative to the API base, query string included) to an answer or a list of answers. */
export type FakeRoutes = Record<string, FakeAnswer | FakeAnswer[]>;

export interface FakeFetch {
  fetchFn: typeof fetch;
  requests: RecordedRequest[];
}

/** Build a fake fetch for the API at `apiBase`; a route given a list answers with its items in turn, then the last. */
export function fakeFetch(apiBase: string, routes: FakeRoutes): FakeFetch {
  const requests: RecordedRequest[] = [];
  const calls = new Map<string, number>();
  const fetchFn = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : input.toString();
    const method = init?.method ?? "GET";
    requests.push({
      method,
      url,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: typeof init?.body === "string" ? init.body : "",
    });
    const key = `${method} ${url.slice(apiBase.length)}`;
    const route = routes[key];
    if (route === undefined) {
      return Promise.resolve(new Response(JSON.stringify({ message: `No fake route for ${key}` }), { status: 404 }));
    }
    const count = calls.get(key) ?? 0;
    calls.set(key, count + 1);
    const answers = Array.isArray(route) ? route : [route];
    const answer = answers[Math.min(count, answers.length - 1)];
    if (answer === undefined) {
      return Promise.reject(new Error(`Empty fake route for ${key}`));
    }
    if ("error" in answer) {
      return Promise.reject(answer.error);
    }
    return Promise.resolve(new Response(JSON.stringify(answer.json), { status: answer.status ?? 200 }));
  }) as typeof fetch;
  return { fetchFn, requests };
}
