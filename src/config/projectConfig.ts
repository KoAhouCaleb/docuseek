import * as fs from 'node:fs';
import * as path from 'node:path';

export interface ExternalProjectConfig {
  name: string;
  baseUrl: string;
  datasetId: string;
  /** API keys are never stored here — always looked up from SecretStore by `name`. */
}

interface ExternalProjectsFile {
  projects: ExternalProjectConfig[];
}

/**
 * External project allow-list (spec §6/§7). Kept in extension storage rather than
 * settings.json since it's structured, per-entry-editable data owned by the webview UI,
 * not a simple scalar setting.
 */
export class ExternalProjectStore {
  private readonly filePath: string;

  constructor(storageDir: string) {
    this.filePath = path.join(storageDir, 'externalProjects.json');
  }

  list(): ExternalProjectConfig[] {
    try {
      const data = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as ExternalProjectsFile;
      return data.projects ?? [];
    } catch {
      return [];
    }
  }

  private writeAll(projects: ExternalProjectConfig[]): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify({ projects }, null, 2), 'utf8');
  }

  upsert(project: ExternalProjectConfig): void {
    const projects = this.list().filter((p) => p.name !== project.name);
    projects.push(project);
    this.writeAll(projects);
  }

  remove(name: string): void {
    this.writeAll(this.list().filter((p) => p.name !== name));
  }

  get(name: string): ExternalProjectConfig | undefined {
    return this.list().find((p) => p.name === name);
  }
}
