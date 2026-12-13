import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import subjectRoutes from './routes/subjectRoutes';
import { getSubjects } from './utils/fileUtils';
import { initDb } from './utils/db';
import { requireApiToken } from './middleware/auth';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 5051;
// Bind to loopback by default; set HOST=0.0.0.0 only when deliberately
// exposing the backend beyond this machine (API_TOKEN is still required).
const HOST = process.env.HOST || '127.0.0.1';

// CORS is restricted to an allowlist. Default: the local Vite frontend.
// Override with CORS_ORIGINS="https://example.com,https://other.example".
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

app.disable('x-powered-by');
app.use(cors({
    origin: (origin, callback) => {
        // Non-browser clients (no Origin header) are still gated by the
        // API token below; browsers only get CORS approval for allowlisted
        // origins, anything else receives no Access-Control-Allow-Origin.
        callback(null, !origin || allowedOrigins.includes(origin));
    },
}));
// Cap request bodies: quiz submissions are small JSON payloads.
app.use(express.json({ limit: '100kb' }));

// Initialize Database
initDb().catch(console.error);

// Run initialization to ensure rename.md files exist
getSubjects();

// Health check stays public and reveals nothing beyond liveness.
app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
});

// Every API route requires the API_TOKEN (fail-closed when unset).
app.use('/api/subjects', requireApiToken, subjectRoutes);

// JSON error responses for oversized / malformed bodies instead of HTML.
app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (err && err.type === 'entity.too.large') {
        return res.status(413).json({ error: 'Dữ liệu gửi lên quá lớn' });
    }
    if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'JSON không hợp lệ' });
    }
    return next(err);
});

app.listen(PORT, HOST, () => {
    console.log(`Server is running on http://${HOST}:${PORT}`);
});
