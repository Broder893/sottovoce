// The sealed search without a pharmacy: a person asks a legal advice service "do you help with
// any of these?" and the service cannot read which ones. Both are invented.
// Run: node kit/examples/private-question.mjs
import { answerSearch, openAnswer, SEARCH_SIZE, sealSearch, STOCK_SIZE } from "../sealed-search.js";

const SERVICE = "riverside_legal_advice"; // both sides must use the same name and the same topic ids

/** The service's server. It gets the text of a request and returns the text of an answer. */
async function service(requestText) {
  const topics = ["benefits-appeal", "debt", "eviction", "leaving-a-violent-home", "unfair-dismissal"];
  const request = JSON.parse(requestText);
  const canRead = topics.filter((topic) => requestText.includes(topic));
  const answer = JSON.stringify(await answerSearch(request, topics, SERVICE));
  return { answer, sees: { points: request.points, canRead } };
}

// The person's own device. `state` holds the questions and a one-time secret: it stays here.
const questions = ["leaving-a-violent-home", "immigration-status"];
const { request, state } = await sealSearch(questions, SERVICE);
const sent = JSON.stringify(request);
const { answer, sees } = await service(sent);
const offered = await openAnswer(JSON.parse(answer), state);

console.log(`THE PERSON wants to know if ${SERVICE} helps with:
  ${questions.join(", ")}

WHAT WAS SENT: ${sent.length} characters, with ${request.points.length} sealed points. The first two:
  ${request.points.slice(0, 2).join("\n  ")}

WHAT THE SERVICE COULD READ
  Topics named in the request: ${sees.canRead.join(", ") || "none"}
  Points: always ${SEARCH_SIZE}, filled up with random ones, so not even how many questions there were.
  It answered with ${answer.length} characters, without learning whether anything matched.

WHAT THE PERSON LEARNED
${questions.map((q) => `  ${q}: ${offered.includes(q) ? "offered" : "not offered"}`).join("\n")}
  The answer always has ${STOCK_SIZE} sealed points, so it does not show how many topics there are.

WHAT THIS DOES NOT PROTECT
  The service still learns that somebody asked, when, and from which network address. Here, that
  alone can say a lot: a real one should offer this search to every visitor, on an ordinary page.
  Whoever sees the result learns it too: an AI that reads "offered" learns that, not the topic.
  Anyone can ask again about other topics, ${SEARCH_SIZE} at a time, until they know the whole list.
  Only a limit on requests slows that down, and this example has none.
  The service can lie about what it offers. This code has had no outside security review.`);
