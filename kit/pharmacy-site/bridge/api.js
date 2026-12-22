/**
 * Ask this pharmacy's own server. Returns its JSON, which is {ok: false, reason} when it refuses.
 * Throws when it gave no usable answer in 12 seconds, so the caller cannot know what happened.
 * A chat message has 90 seconds: one silent server must not use them up.
 */
export async function post(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });
  if (response.status >= 500) throw new Error("The pharmacy's server failed.");
  return response.json();
}
