import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const NO_PROJECT_ID = '__no_project__';
const OUTSIDE_PROJECT_ID = 'outside-of-project';

export function resolveProjectsDir() {
  if (process.env.CHAT_MANAGER_PROJECTS_DIR) {
    return process.env.CHAT_MANAGER_PROJECTS_DIR;
  }
  return join(homedir(), '.gemini', 'config', 'projects');
}

export function loadProjectMap(projectsDir = resolveProjectsDir()) {
  const map = new Map();
  if (!projectsDir || !existsSync(projectsDir)) return map;

  let entries = [];
  try {
    entries = readdirSync(projectsDir, { withFileTypes: true });
  } catch {
    return map;
  }

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    try {
      const raw = JSON.parse(readFileSync(join(projectsDir, entry.name), 'utf-8'));
      const id = typeof raw?.id === 'string' && raw.id ? raw.id : entry.name.slice(0, -5);
      if (!id || id === OUTSIDE_PROJECT_ID) continue;
      if (raw?.sidecar) continue;
      const name = typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim() : id.slice(0, 8);
      map.set(id, { id, name });
    } catch {
      // Ignore malformed project JSON files
    }
  }
  return map;
}

export function normalizeProjectId(rawProjectId) {
  if (!rawProjectId || rawProjectId === OUTSIDE_PROJECT_ID) {
    return NO_PROJECT_ID;
  }
  return rawProjectId;
}
