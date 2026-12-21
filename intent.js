// Character trigrams tolerate spelling variations. The classifier can ask
// for information or suggest an action, but cannot approve a write.
const examples = {
  where: [
    "change my location",
    "i have moved",
    "update my shipping details",
    "change my adress",
    "wrong building",
    "my location is incorrect",
    "ghar badal gaya",
    "घर बदल गया",
    "வீடு மாறிவிட்டது",
  ],
  when: [
    "try again later",
    "can you come back",
    "another attempt please",
    "bring it again",
    "i was away",
    "nobody was home",
    "i missed your call",
    "phir se bhejo",
    "दोबारा भेजो",
    "மீண்டும் அனுப்பவும்",
  ],
  prepaid: [
    "can i pay digitally",
    "send a payment url",
    "switch to digital payment",
    "cashless payment",
    "can i use a card",
    "card se payment",
    "कार्ड से भुगतान",
    "கார்டில் பணம்",
  ],
  ops: [
    "speak to support",
    "i need a person",
    "call me please",
    "talk to someone",
    "complaint",
    "customer care",
    "किसी से बात",
    "உதவி வேண்டும்",
  ],
};
function features(text) {
  const s = " " + text.toLowerCase().replace(/\d+/g, "#").trim() + " ";
  return new Set(
    Array.from({ length: s.length - 2 }, (_, i) => s.slice(i, i + 3)),
  );
}
const model = Object.entries(examples).flatMap(([label, list]) =>
  list.map((t) => [label, features(t)]),
);
export function predict(text) {
  const input = features(text);
  let best = 0.58,
    winner = "redirect";
  for (const [label, v] of model) {
    let common = 0;
    for (const f of v) if (input.has(f)) common++;
    const score = common / Math.sqrt(v.size * input.size);
    if (score > best) {
      best = score;
      winner = label;
    }
  }
  return winner;
}
