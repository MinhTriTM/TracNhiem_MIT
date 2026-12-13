import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';

declare global {
    namespace Express {
        interface Request {
            authenticated?: boolean;
        }
    }
}

const timingSafeEqual = (a: string, b: string): boolean => {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) {
        // Still run a comparison to avoid leaking length via timing.
        crypto.timingSafeEqual(bufA, bufA);
        return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Token authentication for the whole API, fail-closed:
 * - The expected token comes from the API_TOKEN environment variable.
 * - If API_TOKEN is unset/empty the API refuses every request (503)
 *   instead of silently running unauthenticated.
 * - Clients send `Authorization: Bearer <token>` or `X-API-Token: <token>`.
 */
export const requireApiToken = (req: Request, res: Response, next: NextFunction) => {
    const expected = process.env.API_TOKEN;
    if (!expected) {
        return res.status(503).json({ error: 'API_TOKEN chưa được cấu hình trên server' });
    }

    const authHeader = req.header('authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : '';
    const provided = bearer || req.header('x-api-token') || '';

    if (!provided || !timingSafeEqual(provided, expected)) {
        return res.status(401).json({ error: 'Chưa xác thực' });
    }

    req.authenticated = true;
    return next();
};
