import type { ExtensionToWebviewMessage, WebviewState, WebviewToExtensionMessage } from '../messages';

declare function acquireVsCodeApi(): {
  postMessage(message: WebviewToExtensionMessage): void;
};

const vscode = acquireVsCodeApi();
const root = document.getElementById('root')!;

let state: WebviewState | undefined;
let lastReportHtml = '';

function post(message: WebviewToExtensionMessage): void {
  vscode.postMessage(message);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  for (const child of children) node.append(child);
  return node;
}

function render(): void {
  root.innerHTML = '';
  if (!state) {
    root.append(el('p', {}, ['Loading...']));
    return;
  }

  root.append(renderRagflowSection());
  root.append(renderExternalProjectsSection());
  root.append(renderSyncSettingsSection());
  root.append(renderStatusSection());
  root.append(renderMcpSection());

  if (lastReportHtml) {
    const reportContainer = el('div', { id: 'report' });
    reportContainer.innerHTML = lastReportHtml;
    root.append(reportContainer);
  }
}

function renderRagflowSection(): HTMLElement {
  const baseUrlInput = el('input', { type: 'text', id: 'baseUrl', value: state!.settings.ragflowBaseUrl });
  const apiKeyInput = el('input', {
    type: 'password',
    id: 'apiKey',
    placeholder: state!.hasOwnApiKey ? '(saved — leave blank to keep)' : 'API key',
  });

  const saveBtn = el('button', {}, ['Save']);
  saveBtn.addEventListener('click', () => {
    post({
      type: 'saveRagflowConfig',
      baseUrl: (document.getElementById('baseUrl') as HTMLInputElement).value,
      apiKey: (document.getElementById('apiKey') as HTMLInputElement).value || undefined,
    });
  });

  const testBtn = el('button', {}, ['Test RAGFlow Connection']);
  testBtn.addEventListener('click', () => {
    post({
      type: 'testConnection',
      baseUrl: (document.getElementById('baseUrl') as HTMLInputElement).value,
      apiKey: (document.getElementById('apiKey') as HTMLInputElement).value,
    });
  });

  return el('section', {}, [
    el('h2', {}, ['RAGFlow Connection']),
    el('label', {}, ['Base URL']),
    baseUrlInput,
    el('label', {}, ['API Key']),
    apiKeyInput,
    el('div', { class: 'button-row' }, [saveBtn, testBtn]),
    el('p', {}, [`Dataset ID: ${state!.settings.ragflowDatasetId || '(created on first activation)'}`]),
  ]);
}

function renderExternalProjectsSection(): HTMLElement {
  const list = el(
    'ul',
    {},
    state!.externalProjects.map((p) => {
      const removeBtn = el('button', {}, ['Remove']);
      removeBtn.addEventListener('click', () => post({ type: 'removeExternalProject', name: p.name }));
      return el('li', {}, [`${p.name} — ${p.baseUrl} (read-only)`, removeBtn]);
    }),
  );

  const nameInput = el('input', { type: 'text', placeholder: 'name' });
  const urlInput = el('input', { type: 'text', placeholder: 'base URL' });
  const datasetInput = el('input', { type: 'text', placeholder: 'dataset ID' });
  const keyInput = el('input', { type: 'password', placeholder: 'API key' });
  const addBtn = el('button', {}, ['Add external project']);
  addBtn.addEventListener('click', () => {
    post({
      type: 'saveExternalProject',
      project: {
        name: (nameInput as HTMLInputElement).value,
        baseUrl: (urlInput as HTMLInputElement).value,
        datasetId: (datasetInput as HTMLInputElement).value,
      },
      apiKey: (keyInput as HTMLInputElement).value || undefined,
    });
  });

  return el('section', {}, [
    el('h2', {}, ['External Projects (read-only)']),
    list,
    el('div', { class: 'form-row' }, [nameInput, urlInput, datasetInput, keyInput, addBtn]),
  ]);
}

function renderSyncSettingsSection(): HTMLElement {
  const debounceInput = el('input', {
    type: 'number',
    value: String(state!.settings.debounceMs),
  });
  debounceInput.addEventListener('change', () => {
    post({ type: 'updateSetting', key: 'sync.debounceMs', value: Number((debounceInput as HTMLInputElement).value) });
  });

  const ignoreInput = el('textarea', {}, [state!.settings.ignoreExtraPatterns.join('\n')]);
  ignoreInput.addEventListener('change', () => {
    const value = (ignoreInput as HTMLTextAreaElement).value.split('\n').filter((l) => l.trim().length > 0);
    post({ type: 'updateSetting', key: 'ignore.extraPatterns', value });
  });

  const cleanupSteps = ['python.stripSignatureBoilerplate', 'python.normalizeDocstringBody'];
  const cleanupToggles = cleanupSteps.map((id) => {
    const checked = state!.settings.cleanupStepOverrides[id] ?? true;
    const checkbox = el('input', { type: 'checkbox', id: `cleanup-${id}` });
    (checkbox as HTMLInputElement).checked = checked;
    checkbox.addEventListener('change', () => {
      post({
        type: 'updateSetting',
        key: 'cleanup.steps',
        value: { ...state!.settings.cleanupStepOverrides, [id]: (checkbox as HTMLInputElement).checked },
      });
    });
    return el('div', {}, [checkbox, el('label', { for: `cleanup-${id}` }, [` ${id}`])]);
  });

  const resyncBtn = el('button', {}, ['Resync entire project']);
  resyncBtn.addEventListener('click', () => post({ type: 'resyncProject' }));

  return el('section', {}, [
    el('h2', {}, ['Sync Settings']),
    el('label', {}, ['Debounce interval (ms)']),
    debounceInput,
    el('label', {}, ['Extra ignore patterns (one per line)']),
    ignoreInput,
    el('h3', {}, ['Docstring cleanup steps (Python) — disable to A/B test retrieval quality']),
    ...cleanupToggles,
    el('div', { class: 'button-row' }, [resyncBtn]),
  ]);
}

function renderStatusSection(): HTMLElement {
  const rows = state!.syncStatuses.map(({ uri, status }) => {
    const resyncBtn = el('button', {}, ['Resync']);
    resyncBtn.addEventListener('click', () => post({ type: 'resyncFile', uri }));
    const label = `${uri.replace(/^.*[/\\]/, '')} — ${status.phase}${status.dirty ? ' (dirty)' : ''}${status.lastError ? ` — error: ${status.lastError.message}` : ''}`;
    return el('li', {}, [label, resyncBtn]);
  });

  return el('section', {}, [el('h2', {}, ['Sync Activity']), el('ul', {}, rows)]);
}

function renderMcpSection(): HTMLElement {
  const restartBtn = el('button', {}, ['Restart MCP server']);
  restartBtn.addEventListener('click', () => post({ type: 'restartMcpServer' }));

  const writeConfigBtn = el('button', {}, ['Write MCP client config (.mcp.json)']);
  writeConfigBtn.addEventListener('click', () => post({ type: 'writeMcpClientConfig' }));

  return el('section', {}, [
    el('h2', {}, ['MCP Server']),
    el('p', {}, [`Status: ${state!.mcpStatus.running ? 'running' : 'stopped'} on port ${state!.mcpStatus.port}`]),
    el('div', { class: 'button-row' }, [restartBtn, writeConfigBtn]),
  ]);
}

window.addEventListener('message', (event: MessageEvent<ExtensionToWebviewMessage>) => {
  const message = event.data;
  switch (message.type) {
    case 'state':
      state = message.state;
      render();
      return;
    case 'testConnectionReport': {
      const { report } = message;
      const lines = report.steps
        .map((s) => `<li class="${s.ok ? 'ok' : 'fail'}">${s.step}: ${s.ok ? 'OK' : 'FAILED'} (${s.durationMs}ms)${s.error ? ` — ${s.error.message}` : ''}</li>`)
        .join('');
      lastReportHtml = `<section><h2>Connection Test Report — ${report.overallOk ? 'PASSED' : 'FAILED'}</h2><ul>${lines}</ul></section>`;
      render();
      return;
    }
    case 'syncStatusUpdate':
      if (state) {
        const idx = state.syncStatuses.findIndex((s) => s.uri === message.uri);
        if (idx >= 0) state.syncStatuses[idx] = { uri: message.uri, status: message.status };
        else state.syncStatuses.push({ uri: message.uri, status: message.status });
        render();
      }
      return;
    case 'error':
      lastReportHtml = `<section class="error"><p>${message.message}</p></section>`;
      render();
      return;
  }
});

post({ type: 'ready' });
render();
