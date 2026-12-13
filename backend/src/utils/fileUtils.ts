import fs from 'fs';
import path from 'path';

// Resolve database path relative to the current working directory (backend folder)
export const DB_PATH = path.resolve(process.cwd(), '../Database');

// subjectId/quizId come from URL params and must never contain path
// separators, dots or other characters that could escape Database/.
const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export const isValidId = (id: unknown): id is string =>
    typeof id === 'string' && ID_PATTERN.test(id);

/**
 * Resolve `segments` inside DB_PATH. Returns null when any segment is not a
 * whitelisted id or when the resolved (and, if it exists, real) path would
 * fall outside DB_PATH — this blocks `../`, encoded separators (`%2F`,
 * decoded by Express before reaching here) and absolute paths.
 */
export const resolveWithinDb = (...segments: string[]): string | null => {
    if (segments.some((segment) => !isValidId(segment))) {
        return null;
    }
    const resolved = path.resolve(DB_PATH, ...segments);
    if (resolved !== DB_PATH && !resolved.startsWith(DB_PATH + path.sep)) {
        return null;
    }
    if (fs.existsSync(resolved)) {
        // Defend against symlinks inside Database/ pointing outside it.
        const realDb = fs.realpathSync(DB_PATH);
        const realResolved = fs.realpathSync(resolved);
        if (realResolved !== realDb && !realResolved.startsWith(realDb + path.sep)) {
            return null;
        }
    }
    return resolved;
};

export interface SubjectInfo {
    id: string;
    name: string;
    summary: string;
    overview: string;
}

export const ensureRenameMd = (subjectDir: string, subjectId: string) => {
    const renamePath = path.join(subjectDir, 'rename.md');
    if (!fs.existsSync(renamePath)) {
        const content = `# Tên môn: ${subjectId}\n\n**Tóm tắt:** Đây là môn học ${subjectId}.\n\n**Tổng quan:** Môn học này cung cấp các kiến thức cơ bản về ${subjectId}, giúp sinh viên nắm vững lý thuyết và thực hành qua các bài tập trắc nghiệm.`;
        fs.writeFileSync(renamePath, content, 'utf-8');
    }
};

export const parseRenameMd = (content: string): Partial<SubjectInfo> => {
    const lines = content.split('\n');
    let name = '';
    let summary = '';
    let overview = '';

    for (let line of lines) {
        if (line.startsWith('# Tên môn:')) {
            name = line.replace('# Tên môn:', '').trim();
        } else if (line.startsWith('**Tóm tắt:**')) {
            summary = line.replace('**Tóm tắt:**', '').trim();
        } else if (line.startsWith('**Tổng quan:**')) {
            overview = line.replace('**Tổng quan:**', '').trim();
        }
    }

    return { name, summary, overview };
};

export const getSubjects = (): SubjectInfo[] => {
    if (!fs.existsSync(DB_PATH)) {
        return [];
    }

    const items = fs.readdirSync(DB_PATH);
    const subjects: SubjectInfo[] = [];

    for (const item of items) {
        const subjectPath = path.join(DB_PATH, item);
        const stat = fs.statSync(subjectPath);

        if (stat.isDirectory()) {
            ensureRenameMd(subjectPath, item);
            const renameContent = fs.readFileSync(path.join(subjectPath, 'rename.md'), 'utf-8');
            const parsed = parseRenameMd(renameContent);

            subjects.push({
                id: item,
                name: parsed.name || item,
                summary: parsed.summary || '',
                overview: parsed.overview || ''
            });
        }
    }

    return subjects;
};

export const getQuizzes = (subjectId: string) => {
    const subjectPath = resolveWithinDb(subjectId);
    if (!subjectPath || !fs.existsSync(subjectPath)) return [];

    const items = fs.readdirSync(subjectPath);
    return items.filter(item => item.endsWith('.json')).map(item => item.replace('.json', ''));
};

export const getQuizData = (subjectId: string, quizId: string) => {
    if (!isValidId(quizId)) return null;
    const subjectPath = resolveWithinDb(subjectId);
    if (!subjectPath) return null;
    const quizPath = path.resolve(subjectPath, `${quizId}.json`);
    if (!quizPath.startsWith(subjectPath + path.sep)) return null;
    if (!fs.existsSync(quizPath)) return null;
    // Re-check the real path so a symlinked quiz file cannot escape Database/.
    const realDb = fs.realpathSync(DB_PATH);
    const realQuizPath = fs.realpathSync(quizPath);
    if (!realQuizPath.startsWith(realDb + path.sep)) return null;

    const content = fs.readFileSync(realQuizPath, 'utf-8');
    return JSON.parse(content);
};
