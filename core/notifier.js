import {
  ensureStudyStore,
  getDueReviewItems,
  computeStreakDays,
  toLocalDateKey,
  formatDurationZh,
  getLangDisplayName,
} from './study-store.js';

function truncateChars(str, maxChars) {
  const chars = Array.from(String(str ?? ''));
  return chars.length > maxChars ? chars.slice(0, maxChars).join('') : chars.join('');
}

/**
 * Builds an engaging, ADHD-friendly review reminder naming real due words & videos.
 */
export function buildReviewReminderMessage(rawStore, options = {}) {
  const store = ensureStudyStore(rawStore);
  const now = typeof options.now === 'number' ? options.now : Date.now();
  const due = getDueReviewItems(store, { now });
  const streak = computeStreakDays(store.days, now);
  const todayKey = toLocalDateKey(now);
  const todaySec = Number(store.days?.[todayKey]?.totalSec || 0);
  const webAppUrl = String(options.webAppUrl || '').trim();
  const reviewUrl = /^https?:\/\//i.test(webAppUrl)
    ? `${webAppUrl.split('#')[0]}#review`
    : '';

  if (due.length > 0) {
    const top = due[0];
    const sampleWords = due
      .slice(0, 3)
      .map((i) => `「${truncateChars(i.text || '', 18)}」`)
      .join('、');
    const sourceTitle = top.videoTitle ? `《${truncateChars(top.videoTitle, 22)}》` : '';
    const estMin = Math.max(1, Math.min(8, Math.ceil(due.length / 5)));
    const streakNote = streak > 0 ? `・維持 ${streak} 天連續紀錄` : '';

    return {
      shouldNotify: true,
      dueCount: due.length,
      title: `SubLite 複習提醒（${due.length} 張到期）`,
      body: `${sourceTitle}${sampleWords} 等 ${due.length} 張到期囉！花 ${estMin} 分鐘刷完${streakNote}`,
      clickUrl: reviewUrl,
      tags: ['books', 'fire'],
    };
  }

  if (todaySec < 60 && store.items.length > 0) {
    const latest = store.items[0];
    const langLabel = getLangDisplayName(latest?.lang);
    return {
      shouldNotify: true,
      dueCount: 0,
      title: 'SubLite 每日語言打卡提醒',
      body: `今天還沒開始學${langLabel}！花 3 分鐘開片或做 3 題 AI 小測驗${
        streak > 0 ? `，守住 ${streak} 天連續紀錄` : ''
      }`,
      clickUrl: reviewUrl,
      tags: ['headphones'],
    };
  }

  return {
    shouldNotify: false,
    dueCount: 0,
    title: 'SubLite 進度超棒',
    body: `今日已投入 ${formatDurationZh(todaySec)}，待複習卡片已清空！`,
    clickUrl: reviewUrl,
    tags: ['white_check_mark'],
  };
}

/**
 * Dispatches a push notification to ntfy.sh (iPhone/Android/iPad), Discord Webhook, or Telegram Bot.
 */
export async function sendExternalNotification(config, message, fetchFn = fetch) {
  const channel = String(config?.notifyChannel || 'ntfy').trim();
  const title = truncateChars(message?.title || 'SubLite 複習提醒', 250);
  const body = String(message?.body || '');
  const rawClickUrl = String(message?.clickUrl || '').trim();
  const clickUrl = /^https?:\/\//i.test(rawClickUrl) ? rawClickUrl : '';

  if (channel === 'ntfy') {
    const rawServer = String(config?.ntfyServer || '').trim();
    const baseServer = (rawServer || 'https://ntfy.sh').replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(baseServer)) {
      return { ok: false, error: 'ntfy 伺服器網址必須以 http:// 或 https:// 開頭' };
    }

    let rawTopic = String(config?.ntfyTopic || '').trim();
    if (rawTopic.toLowerCase().startsWith(`${baseServer.toLowerCase()}/`)) {
      rawTopic = rawTopic.slice(baseServer.length + 1);
    } else if (/^https?:\/\//i.test(rawTopic)) {
      try {
        const u = new URL(rawTopic);
        rawTopic = u.pathname.replace(/^\/+/, '');
      } catch {
        // fallback to sanitization below
      }
    }
    const topic = rawTopic.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!topic) {
      return { ok: false, error: '請先填寫 ntfy 專屬頻道名稱（建議英文＋亂數，例如 sublite-hanqun-8821）' };
    }

    const payload = {
      topic,
      title,
      message: truncateChars(body, 4000),
      priority: 3,
      tags: Array.isArray(message?.tags) ? message.tags : ['books'],
    };
    if (clickUrl) {
      payload.click = clickUrl;
      payload.actions = [{ action: 'view', label: '立即複習', url: clickUrl, clear: true }];
    }

    try {
      const resp = await fetchFn(baseServer, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        return { ok: false, error: `ntfy 推播失敗（HTTP ${resp.status}）` };
      }
      return { ok: true, channel: 'ntfy', topic };
    } catch (err) {
      return { ok: false, error: `ntfy 推播失敗：${err?.message || '網路連線異常'}` };
    }
  }

  if (channel === 'discord') {
    const webhook = String(config?.discordWebhook || '').trim();
    if (
      !/^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\//i.test(webhook)
    ) {
      return { ok: false, error: '請貼上有效的 Discord Webhook 網址' };
    }
    const content = truncateChars(
      `**${title}**\n${body}${clickUrl ? `\n👉 ${clickUrl}` : ''}`,
      2000
    );
    try {
      const resp = await fetchFn(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
      });
      if (!resp.ok) {
        return { ok: false, error: `Discord 通知發送失敗（HTTP ${resp.status}）` };
      }
      return { ok: true, channel: 'discord' };
    } catch (err) {
      return { ok: false, error: `Discord 通知發送失敗：${err?.message || '網路連線異常'}` };
    }
  }

  if (channel === 'telegram') {
    const botToken = String(config?.telegramBotToken || '').trim();
    const chatId = String(config?.telegramChatId || '').trim();
    if (!botToken || !chatId) {
      return { ok: false, error: '請填寫 Telegram Bot Token 與 Chat ID' };
    }
    if (!/^\d+:[A-Za-z0-9_-]+$/.test(botToken)) {
      return { ok: false, error: 'Telegram Bot Token 格式無效（應為 數字:英數字串）' };
    }
    const text = truncateChars(
      `${title}\n${body}${clickUrl ? `\n${clickUrl}` : ''}`,
      4096
    );
    try {
      const resp = await fetchFn(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok) {
        return {
          ok: false,
          error: `Telegram 推播失敗：${data?.description || `HTTP ${resp.status}`}`,
        };
      }
      return { ok: true, channel: 'telegram' };
    } catch (err) {
      return { ok: false, error: `Telegram 推播失敗：${err?.message || '網路連線異常'}` };
    }
  }

  return { ok: false, error: `不支援的通知通道：${channel}` };
}
