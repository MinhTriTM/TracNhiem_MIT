// Regression tests for SEC-2026-12-14-387: path traversal, API token auth
// (fail-closed), CORS allowlist, practice-mode answer protection, body cap.
// Run with: npm test   (builds first, then spawns dist/index.js)
const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');

const TOKEN = 'test-token-sec387';
let passed = 0;
const check = (name, cond) => {
    assert(cond, name);
    passed += 1;
    console.log(`ok - ${name}`);
};

const startServer = (port, extraEnv) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'dist', 'index.js')], {
        cwd: path.join(__dirname, '..'),
        env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ...extraEnv },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
    return child;
};

const waitHealth = async (port) => {
    for (let i = 0; i < 50; i += 1) {
        try {
            const res = await fetch(`http://127.0.0.1:${port}/health`);
            if (res.ok) return;
        } catch (_) { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`server on ${port} did not become healthy`);
};

const main = async () => {
    const port = 18051;
    const base = `http://127.0.0.1:${port}`;
    const auth = { Authorization: `Bearer ${TOKEN}` };
    const server = startServer(port, { API_TOKEN: TOKEN });
    let noTokenServer;
    try {
        await waitHealth(port);

        // Health is public, API is not.
        let res = await fetch(`${base}/health`);
        check('health khong can auth -> 200', res.status === 200);

        res = await fetch(`${base}/api/subjects`);
        check('khong auth -> 401', res.status === 401);

        res = await fetch(`${base}/api/subjects`, { headers: { Authorization: 'Bearer wrong-token' } });
        check('token sai -> 401', res.status === 401);

        // Practice mode must not leak answers without auth.
        res = await fetch(`${base}/api/subjects/LSD/quiz/De_1_bosung?mode=practice`);
        const practiceNoAuth = await res.text();
        check('practice khong auth -> 401, khong lo dap an',
            res.status === 401 && !practiceNoAuth.includes('"answer"'));

        // Valid quiz still works with auth; answers hidden outside practice.
        res = await fetch(`${base}/api/subjects/LSD/quiz/De_1_bosung`, { headers: auth });
        const quiz = await res.json();
        check('quiz hop le co auth -> 200', res.status === 200 && Array.isArray(quiz.questions) && quiz.questions.length > 0);
        check('ngoai practice khong co answer', quiz.questions.every((q) => !('answer' in q)));

        res = await fetch(`${base}/api/subjects/LSD/quiz/De_1_bosung?mode=practice`, { headers: auth });
        const practice = await res.json();
        check('practice co auth -> 200 kem dap an',
            res.status === 200 && practice.questions.every((q) => 'answer' in q));

        // Path traversal attempts (encoded separators, dots, absolute paths)
        // must be rejected and must not read files outside Database/.
        const traversalPaths = [
            '/api/subjects/LSD/quiz/..%2F..%2Ffrontend%2Fpackage',
            '/api/subjects/LSD/quiz/%2e%2e%2f%2e%2e%2ffrontend%2fpackage',
            '/api/subjects/LSD/quiz/%2Fetc%2Fpasswd',
            '/api/subjects/..%2Ffrontend/quiz/package',
            '/api/subjects/LSD/quiz/De_1_bosung.json',
        ];
        for (const p of traversalPaths) {
            res = await fetch(`${base}${p}`, { headers: auth });
            const body = await res.text();
            check(`traversal bi chan: ${p}`,
                (res.status === 400 || res.status === 404) && !body.includes('"questions"'));
        }

        // CORS: unknown origin gets no approval, local frontend does.
        res = await fetch(`${base}/api/subjects`, { headers: { ...auth, Origin: 'https://evil.example' } });
        check('CORS origin la khong duoc phep',
            res.headers.get('access-control-allow-origin') !== 'https://evil.example');

        res = await fetch(`${base}/api/subjects`, {
            method: 'OPTIONS',
            headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET' },
        });
        check('CORS preflight origin la khong duoc phep',
            res.headers.get('access-control-allow-origin') !== 'https://evil.example');

        res = await fetch(`${base}/api/subjects`, { headers: { ...auth, Origin: 'http://localhost:3000' } });
        check('CORS origin frontend local duoc phep',
            res.headers.get('access-control-allow-origin') === 'http://localhost:3000');

        // Oversized body is rejected.
        res = await fetch(`${base}/api/subjects/LSD/quiz/De_1_bosung/submit`, {
            method: 'POST',
            headers: { ...auth, 'Content-Type': 'application/json' },
            body: JSON.stringify({ answers: ['x'.repeat(200 * 1024)] }),
        });
        check('body qua lon -> 413', res.status === 413);

        // Fail-closed: without API_TOKEN the API refuses everything.
        const port2 = 18052;
        noTokenServer = startServer(port2, { API_TOKEN: '' });
        await waitHealth(port2);
        res = await fetch(`http://127.0.0.1:${port2}/api/subjects`, { headers: auth });
        check('thieu API_TOKEN -> API tu choi (fail-closed)', res.status === 503);
    } finally {
        server.kill();
        if (noTokenServer) noTokenServer.kill();
    }
    console.log(`\n${passed} checks passed`);
};

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
