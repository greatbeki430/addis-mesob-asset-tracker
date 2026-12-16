// ============================================================
// FILE:   backend/src/utils/scanCodes.js
// STATUS: NEW file - create it at this path
// ============================================================
/**
 * Turns whatever a QR code / barcode contained into a short, ordered list of
 * "candidate" serial numbers / asset tags that we then look up in the database.
 *
 * Manufacturers and offices encode very different things:
 *   PF3K2L91                                           -> plain serial or asset tag
 *   https://support.lenovo.com/?sn=PF3K2L91            -> URL with the serial in the query
 *   https://www.dell.com/support/home/product-support/servicetag/CND9341/overview
 *   S/N: CND9341XYZ  or  SVC TAG: 7XK2L93              -> labelled text
 *   {"serialNumber":"PF3K2L91"}                        -> JSON
 *
 * The most specific candidates come first, so the best match wins.
 */
const MAX_TEXT = 500; // a QR code can hold thousands of characters; we never need that many
const MAX_CODE = 60; // same limit as Asset.serialNumber
const MIN_CODE = 3; // derived tokens must be at least this long (avoids matching noise)
const MIN_WHOLE = 2; // a typed / scanned value that is entirely the code may be shorter (serials allow 2+)
const MAX_CANDIDATES = 30;

const JSON_KEYS =
  /^(serial|serialnumber|serial_number|sn|s\/n|servicetag|service_tag|svctag|assettag|asset_tag|asset|tag|id|code)$/i;
const QUERY_KEYS =
  /^(sn|s\/n|serial|serialno|serialnumber|serial_number|servicetag|service_tag|svctag|assettag|asset_tag|asset|tag|id|code|s|st|q)$/i;
const LABELLED =
  /(?:S\s?\/\s?N|S\s?N|SERIAL(?:\s*(?:NO|NUMBER|NUM|#))?|SERVICE\s*TAG|SVC\s*TAG|ASSET(?:\s*(?:TAG|NO|ID|NUMBER))?|TAG(?:\s*(?:NO|ID))?)\s*[:=#.\-]*\s*([A-Z0-9][A-Z0-9\-_./]{2,59})/gi;

const clean = (value) =>
  String(value ?? "")
    .trim()
    .replace(/^["'`]+|["'`.,;:]+$/g, "")
    .toUpperCase();

const isUsable = (code, min = MIN_CODE) =>
  code.length >= min && code.length <= MAX_CODE;

/** @returns {string[]} unique candidate codes, best first (upper case) */
const extractCandidates = (input) => {
  const text = String(input ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ") // control characters some scanners append (CR/LF, tab)
    .trim()
    .slice(0, MAX_TEXT);
  if (!text) return [];

  const out = [];
  const add = (value, min) => {
    const code = clean(value);
    if (isUsable(code, min) && !out.includes(code)) out.push(code);
  };

  // 1. The whole text, when it is short and is not a URL (the usual case: the QR holds just the serial / tag).
  //    Serial numbers may contain spaces, so whitespace is kept (but collapsed).
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text))
    add(text.replace(/\s+/g, " "), MIN_WHOLE);

  // 2. JSON payloads
  if (/^[{[]/.test(text)) {
    try {
      const walk = (node) => {
        if (Array.isArray(node)) node.forEach(walk);
        else if (node && typeof node === "object") {
          for (const [key, value] of Object.entries(node)) {
            if (typeof value === "object") walk(value);
            else if (JSON_KEYS.test(key)) add(value);
          }
        }
      };
      walk(JSON.parse(text));
    } catch {
      /* not JSON - carry on */
    }
  }

  // 3. URLs: known query parameters first, then the path segments (last one first)
  const urlMatch = text.match(/[a-z][a-z0-9+.-]*:\/\/[^\s]+/i);
  if (urlMatch) {
    try {
      const url = new URL(urlMatch[0]);
      for (const [key, value] of url.searchParams) {
        if (QUERY_KEYS.test(key)) add(value);
      }
      const segments = url.pathname
        .split("/")
        .map((s) => {
          try {
            return decodeURIComponent(s);
          } catch {
            return s;
          }
        })
        .filter(Boolean)
        .reverse();
      // A segment is only worth trying if it looks like a code (has a digit), not a word like "support"
      segments.filter((s) => /\d/.test(s)).forEach(add);
      for (const [, value] of url.searchParams) add(value);
    } catch {
      /* malformed URL - the token pass below still runs */
    }
  }

  // 4. Labelled text:  "S/N: ABC123", "Service Tag 7XK2L93", "Asset Tag: AK-LT-0001"
  for (const match of text.matchAll(LABELLED)) add(match[1]);

  // 5. Last resort: every word-like token (serials are one token, so this finds them in free text)
  text
    .split(/[\s,;|<>()[\]{}"'`]+/)
    .filter((token) => /\d/.test(token)) // a serial / tag nearly always contains a digit
    .forEach(add);

  return out.slice(0, MAX_CANDIDATES);
};

module.exports = { extractCandidates, MAX_CODE };
