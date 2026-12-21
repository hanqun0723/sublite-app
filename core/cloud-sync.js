import { ensureStudyStore, mergeStudyStores } from './study-store.js';

export const SYNC_GIST_FILENAME = 'sublite-study-store.json';
const GITHUB_API = 'https://api.github.com';

function githubHeaders(token) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${String(token || '').trim()}`,
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

function formatGithubError(prefix, resp, payload) {
  const msg = payload?.message || '';
  const remaining = resp?.headers?.get?.('x-ratelimit-remaining');
  if (
    resp.status === 429 ||
    (resp.status === 403 && (remaining === '0' || /rate limit/i.test(msg)))
  ) {
    return `${prefix}：GitHub API 速率上限已達，請稍後再試${msg ? `（${msg}）` : ''}`;
  }
  return `${prefix}（HTTP ${resp.status}）：${msg || '請確認網路與 Token 設定'}`;
}

function parseNextLinkHeader(linkHeader) {
  if (!linkHeader || typeof linkHeader !== 'string') return '';
  for (const part of linkHeader.split(',')) {
    const match = /<([^>]+)>\s*;\s*rel="next"/i.exec(part);
    if (match && /^https:\/\/api\.github\.com\//i.test(match[1])) {
      return match[1];
    }
  }
  return '';
}

/**
 * Finds an existing SubLite private sync gist if gistId wasn't saved yet.
 */
export async function findExistingSyncGist(token, fetchFn = fetch) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return { ok: false, error: '尚未設定 GitHub Token' };

  let nextUrl = `${GITHUB_API}/gists?per_page=100`;
  let pages = 0;

  try {
    while (nextUrl && pages < 10) {
      pages++;
      const resp = await fetchFn(nextUrl, {
        headers: githubHeaders(cleanToken),
      });
      const list = await resp.json().catch(() => null);
      if (!resp.ok || !Array.isArray(list)) {
        return { ok: false, error: formatGithubError('讀取 GitHub Gist 失敗', resp, list) };
      }
      const found = list.find((g) => g?.files && Boolean(g.files[SYNC_GIST_FILENAME]));
      if (found?.id) {
        return { ok: true, gistId: found.id };
      }
      const linkHeader = resp.headers?.get?.('link') || '';
      nextUrl = parseNextLinkHeader(linkHeader);
    }
    return { ok: true, gistId: '' };
  } catch (err) {
    return { ok: false, error: `讀取 GitHub Gist 失敗：${err?.message || '網路連線異常'}` };
  }
}

/**
 * Creates a brand-new SECRET (private) GitHub Gist for SubLite cross-device sync.
 */
export async function createSyncGist(token, initialStore, fetchFn = fetch) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return { ok: false, error: '請先填入具 gist 權限的 GitHub Token' };

  const store = ensureStudyStore(initialStore);
  try {
    const resp = await fetchFn(`${GITHUB_API}/gists`, {
      method: 'POST',
      headers: githubHeaders(cleanToken),
      body: JSON.stringify({
        description: 'SubLite Cross-Device Study Sync (Private)',
        public: false,
        files: {
          [SYNC_GIST_FILENAME]: {
            content: JSON.stringify(store),
          },
        },
      }),
    });

    const payload = await resp.json().catch(() => ({}));
    if (!resp.ok || !payload?.id) {
      return {
        ok: false,
        error: formatGithubError('建立私人 Gist 失敗', resp, payload),
      };
    }
    return { ok: true, gistId: payload.id, htmlUrl: payload.html_url || '' };
  } catch (err) {
    return { ok: false, error: `建立私人 Gist 失敗：${err?.message || '網路連線異常'}` };
  }
}

export async function pullFromGist({ token, gistId }, fetchFn = fetch) {
  const cleanToken = String(token || '').trim();
  const cleanId = String(gistId || '').trim();
  if (!cleanToken || !cleanId) {
    return { ok: false, error: '尚未設定 GitHub Token 或 Gist ID' };
  }

  try {
    const resp = await fetchFn(`${GITHUB_API}/gists/${encodeURIComponent(cleanId)}`, {
      headers: githubHeaders(cleanToken),
      cache: 'no-store',
    });
    const payload = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        error: formatGithubError('拉取雲端 Gist 失敗', resp, payload),
      };
    }

    const fileObj = payload?.files?.[SYNC_GIST_FILENAME];
    if (!fileObj) {
      return { ok: true, store: ensureStudyStore(null), empty: true };
    }

    let content = fileObj.content || '';
    if (fileObj.truncated) {
      if (!fileObj.raw_url) {
        return { ok: false, error: '雲端 Gist 檔案過大且缺少完整下載網址，已中止同步' };
      }
      const rawResp = await fetchFn(fileObj.raw_url, { cache: 'no-store' });
      if (!rawResp.ok) {
        return {
          ok: false,
          error: `下載完整雲端 Gist 內容失敗（HTTP ${rawResp.status}）`,
        };
      }
      content = await rawResp.text();
    }

    try {
      const parsed = content ? JSON.parse(content) : null;
      return { ok: true, store: ensureStudyStore(parsed) };
    } catch {
      return { ok: false, error: '雲端 Gist 檔案 JSON 格式損毀' };
    }
  } catch (err) {
    return { ok: false, error: `拉取雲端 Gist 失敗：${err?.message || '網路連線異常'}` };
  }
}

export async function pushToGist({ token, gistId, store }, fetchFn = fetch) {
  const cleanToken = String(token || '').trim();
  const cleanId = String(gistId || '').trim();
  if (!cleanToken || !cleanId) {
    return { ok: false, error: '尚未設定 GitHub Token 或 Gist ID' };
  }

  const normalized = ensureStudyStore(store);
  try {
    const resp = await fetchFn(`${GITHUB_API}/gists/${encodeURIComponent(cleanId)}`, {
      method: 'PATCH',
      headers: githubHeaders(cleanToken),
      body: JSON.stringify({
        files: {
          [SYNC_GIST_FILENAME]: {
            content: JSON.stringify(normalized),
          },
        },
      }),
    });

    const payload = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        error: formatGithubError('上傳雲端 Gist 失敗', resp, payload),
      };
    }
    return { ok: true, updatedAt: Date.now() };
  } catch (err) {
    return { ok: false, error: `上傳雲端 Gist 失敗：${err?.message || '網路連線異常'}` };
  }
}

/**
 * Full two-way merge sync with GitHub Private Gist:
 * 1) Pull remote store
 * 2) Conflict-free merge local + remote
 * 3) Push merged store back to Gist
 */
export async function syncWithGist({ token, gistId, localStore }, fetchFn = fetch) {
  try {
    let effectiveGistId = String(gistId || '').trim();
    if (!effectiveGistId) {
      const found = await findExistingSyncGist(token, fetchFn);
      if (!found.ok) return found;
      if (found.gistId) {
        effectiveGistId = found.gistId;
      } else {
        const created = await createSyncGist(token, localStore, fetchFn);
        if (!created.ok) return created;
        return {
          ok: true,
          gistId: created.gistId,
          store: ensureStudyStore(localStore),
          syncedAt: Date.now(),
          createdNew: true,
        };
      }
    }

    const pulled = await pullFromGist({ token, gistId: effectiveGistId }, fetchFn);
    if (!pulled.ok) return pulled;

    const merged = mergeStudyStores(localStore, pulled.store);
    const pushed = await pushToGist(
      { token, gistId: effectiveGistId, store: merged },
      fetchFn
    );
    if (!pushed.ok) return pushed;

    return {
      ok: true,
      gistId: effectiveGistId,
      store: merged,
      syncedAt: pushed.updatedAt,
    };
  } catch (err) {
    return { ok: false, error: `雲端 Gist 同步失敗：${err?.message || '網路連線異常'}` };
  }
}

/**
 * Two-way sync with SubLite local/LAN server (`POST /api/sync`).
 */
export async function syncWithLocalServer({ serverUrl, localStore }, fetchFn = fetch) {
  const base = String(serverUrl || '').trim().replace(/\/+$/, '');
  if (!base) return { ok: false, error: '尚未設定本機伺服器網址' };

  try {
    const pullResp = await fetchFn(`${base}/api/sync`, { cache: 'no-store' });
    if (!pullResp.ok) {
      return { ok: false, error: `讀取本機伺服器資料失敗（HTTP ${pullResp.status}）` };
    }
    const pullData = await pullResp.json().catch(() => null);
    if (!pullData || pullData.ok !== true || !pullData.store || typeof pullData.store !== 'object') {
      return {
        ok: false,
        error: pullData?.error || '本機伺服器回傳格式異常，已中止同步以避免覆蓋資料',
      };
    }

    const merged = mergeStudyStores(localStore, pullData.store);

    const pushResp = await fetchFn(`${base}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ store: merged }),
    });
    if (!pushResp.ok) {
      return { ok: false, error: `本機同步失敗（HTTP ${pushResp.status}）` };
    }
    const pushData = await pushResp.json().catch(() => null);
    const finalStore =
      pushData?.ok && pushData.store && typeof pushData.store === 'object'
        ? mergeStudyStores(merged, pushData.store)
        : merged;
    return { ok: true, store: finalStore, syncedAt: Date.now() };
  } catch (err) {
    return { ok: false, error: err?.message || '無法連線到本機伺服器' };
  }
}

// --- Zero-Typing Phone Pairing URL Hash Helpers ---

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64url) {
  let b64 = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

const PAIRING_ALLOWED_KEYS = [
  'provider',
  'apiKey',
  'groqApiKey',
  'model',
  'groqModel',
  'targetLang',
  'serverUrl',
  'gistToken',
  'gistId',
  'notifyChannel',
  'ntfyTopic',
  'ntfyServer',
  'discordWebhook',
  'telegramBotToken',
  'telegramChatId',
];

/**
 * Encodes pairing config into URL fragment `#setup=...` so secrets NEVER hit server HTTP logs.
 */
export function buildPairingUrl(webAppBaseUrl, config) {
  const base = String(webAppBaseUrl || '').trim().split('#')[0];
  if (!base || !/^https?:\/\/[^/\s]+/i.test(base)) return '';
  const compact = {};
  for (const k of PAIRING_ALLOWED_KEYS) {
    if (typeof config?.[k] === 'string' && config[k].trim()) {
      compact[k] = config[k].trim();
    }
  }
  const encoded = utf8ToBase64Url(JSON.stringify(compact));
  return `${base}#setup=${encoded}`;
}

export function parsePairingHash(hashStr) {
  const raw = String(hashStr || '').replace(/^#/, '');
  if (!raw.startsWith('setup=')) return null;
  const payloadToken = raw.slice(6).split('&')[0];
  if (!payloadToken) return null;
  try {
    const json = base64UrlToUtf8(payloadToken);
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

    const safe = Object.create(null);
    for (const k of PAIRING_ALLOWED_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(parsed, k)) continue;
      const val = parsed[k];
      if (typeof val !== 'string') continue;
      const trimmed = val.trim();
      if (!trimmed) continue;
      if ((k === 'serverUrl' || k === 'ntfyServer') && !/^https?:\/\//i.test(trimmed)) {
        continue;
      }
      if (k === 'discordWebhook' && !/^https:\/\//i.test(trimmed)) {
        continue;
      }
      safe[k] = trimmed;
    }
    return { ...safe };
  } catch {
    return null;
  }
}
