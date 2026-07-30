import * as fs from 'node:fs';
import * as path from 'node:path';
import ignore, { type Ignore } from 'ignore';

/**
 * Builds an `ignore` matcher from a workspace root's .gitignore, an optional supplementary
 * .ragignore, and extra config patterns (spec §3.2 step 1, §7).
 */
export function buildIgnoreMatcher(workspaceRoot: string, extraPatterns: string[] = []): Ignore {
  const matcher = ignore();

  for (const fileName of ['.gitignore', '.ragignore']) {
    const filePath = path.join(workspaceRoot, fileName);
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      matcher.add(content);
    } catch {
      // file doesn't exist — fine, both are optional
    }
  }

  if (extraPatterns.length > 0) {
    matcher.add(extraPatterns);
  }

  // Always ignore our own manifest storage and VCS metadata.
  matcher.add(['.git/**', '.docuseek/**']);

  return matcher;
}

export function isIgnored(matcher: Ignore, workspaceRoot: string, absoluteFilePath: string): boolean {
  const relative = path.relative(workspaceRoot, absoluteFilePath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return true; // outside the workspace root entirely
  }
  return matcher.ignores(relative);
}
