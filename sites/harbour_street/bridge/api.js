/**
 * Ask this pharmacy's own server. Returns what it answered after reading the request. Throws, with
 * words for the visitor, when it refused to read it or was silent for 12 seconds: then nobody
 * knows what happened. A chat message has 90 seconds, and one silent server must not use them up.
 */
export async function post(path, body) {
  let response;
  let reply;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });
    reply = await response.json();
  } catch {
    throw new Error("The pharmacy's server did not answer. Try again in a moment.");
  }
  if (!response.ok) throw new Error(reply.reason ?? "The pharmacy's server failed. Try again in a moment.");
  return reply;
}
