// Test helper (v4.8.4): content.js merges lookups asked for together into one GraphQL request
// (top-level fields aliased "q<i>__", variables suffixed "__<i>"). gqSplit(handler) wraps a mock
// route handler written for single queries: a merged request is split back into its queries, each is
// passed to the handler as if it came alone, and their answers are merged under the aliases.
function topFields(body) {
  const out = [];
  let depth = 0, start = 0, str = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (str) { if (c === "\\") i++; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === "{" || c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "}" && --depth === 0) { out.push(body.slice(start, i + 1).trim()); start = i + 1; }
  }
  return out;
}
function gqSplit(handler) {
  return async (route) => {
    const req = route.request();
    let parsed;
    try { parsed = JSON.parse(req.postData() || "{}"); } catch { return handler(route); }
    const m = (parsed.query || "").match(/^\s*query\s*(?:\(([^)]*)\))?\s*\{([\s\S]*)\}\s*$/);
    if (!m || !/\bq\d+__\w+\s*:/.test(m[2])) return handler(route);
    const groups = new Map();
    for (const f of topFields(m[2])) {
      const h = f.match(/^q(\d+)__(\w+)\s*:\s*(\w+)/);
      const i = h[1];
      if (!groups.has(i)) groups.set(i, []);
      const key = h[2], name = h[3];
      groups.get(i).push({ key, text: (key === name ? name : `${key}: ${name}`) + f.slice(h[0].length) });
    }
    const unsuffix = (t, i) => t.replace(new RegExp(`\\$(\\w+)__${i}\\b`, "g"), "$$$1");
    const data = {};
    for (const [i, fields] of groups) {
      const defs = (m[1] || "").split(",").map((d) => d.trim()).filter((d) => new RegExp(`__${i}\\s*:`).test(d)).map((d) => unsuffix(d, i));
      const query = unsuffix(`query ${defs.length ? `(${defs.join(", ")}) ` : ""}{ ${fields.map((f) => f.text).join(" ")} }`, i);
      const variables = Object.fromEntries(Object.entries(parsed.variables || {}).filter(([k]) => k.endsWith(`__${i}`)).map(([k, v]) => [k.slice(0, -(`__${i}`).length), v]));
      const sub = await new Promise((resolve) => {
        handler({
          request: () => ({ postData: () => JSON.stringify({ query, variables }), url: () => req.url(), method: () => req.method(), headers: () => req.headers() }),
          fulfill: (o) => resolve(JSON.parse(o.body || "{}")),
          continue: () => resolve({}), abort: () => resolve({}),
        });
      });
      for (const f of fields) data[`q${i}__${f.key}`] = sub?.data?.[f.key] ?? null;
    }
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  };
}
module.exports = { gqSplit };
// Wrap every api.karasu.live route a test sets up on this page.
function install(page) {
  const orig = page.route.bind(page);
  page.route = (url, h, o) => orig(url, /api\.karasu\.live/.test(String(url)) ? gqSplit(h) : h, o);
}
module.exports.install = install;
