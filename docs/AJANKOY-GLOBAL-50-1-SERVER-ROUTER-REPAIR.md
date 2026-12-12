# Ajanköy Global 50.1 — Safe Server Router Repair

This patch package addresses the confirmed parse failure recorded in GitHub Actions run 48962172558 for head commit 5220e65a9904de19df78fa0795261b75c355eae6.

## Confirmed failure
The Actions log shows this literal text inside server.js at line 75:

```js
if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/tasks') {\n  try {\n    const parsed = req.method === 'POST' ? await body(req) : {};\n    const context = adapter(req, res, parsed);\n    return await tasksHandler(context, context);\n  } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Task API error' }); }\n}\nif ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/yurt-economy') {
```

The literal backslash-n sequences are part of the JavaScript source, so Node throws SyntaxError before the server starts.

## Minimal repair
Replace only the literal escaped line breaks in this one injected route block with actual newline characters. Preserve the original statements, ordering, surrounding routes, exports, and existing handler functions.

Expected output shape:

```js
if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/tasks') {
  try {
    const parsed = req.method === 'POST' ? await body(req) : {};
    const context = adapter(req, res, parsed);
    return await tasksHandler(context, context);
  } catch (error) {
    return send(res, error?.status || 500, { error: error?.message || 'Task API error' });
  }
}
if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/yurt-economy') {
```

Do not replace the complete server.js file from this document. Apply the repair to the current branch file after fetching its current exact content and blob SHA. If the source does not contain the precise literal sequence from the Actions log, stop and inspect the current revision instead of broad search/replace.

## Regression checks
1. `node --check server.js`
2. `npm run check`
3. `npm test`
4. `npm run check` and `npm test` on the exact new commit via GitHub Actions.
5. Re-run and inspect the full jobs for LEGION policy tests and LEGION Agent Bridge Contract.
6. Confirm the server health endpoint and GET /api/tasks?action=health in local/preview smoke testing.

## Policy
Never comment out syntax checks, policy tests, bridge tests or remove the failing route to make CI green. Keep PR #87 in draft until all required jobs pass. Do not deploy to production as part of this fix.
