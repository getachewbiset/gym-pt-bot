const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
  });
}

async function callGemini(apiKey, systemPrompt, contents) {
  const models = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.0-flash-lite"];
  const errors = [];
  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { temperature: 0.7, maxOutputTokens: 1024 },
          }),
        }
      );
      const raw = await res.text();
      if (res.ok) {
        const data = JSON.parse(raw);
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text && text.trim()) {
          return { ok: true, model, text: text.trim() };
        }
        errors.push(`${model}: empty response`);
      } else {
        errors.push(`${model}: HTTP ${res.status} - ${raw.slice(0, 180)}`);
      }
    } catch (e) {
      errors.push(`${model}: ${e.message}`);
    }
  }
  return { ok: false, errors };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });

    try {
      if (path === "/api/health") {
        return json({ status: "ok", app: "Ghion GYM Trainer" });
      }

      // ፈጣን የAPI ግንኙነት ማረጋገጫ (በBrowser ብቻ ለማየት)
      if (path === "/api/check-assistant") {
        const key = (env.GEMINI_API_KEY || "").trim();
        if (!key) return json({ ok: false, reason: "GEMINI_API_KEY ባዶ ነው" });
        const test = await callGemini(key, "Reply with the word OK only.", [
          { role: "user", parts: [{ text: "Test" }] },
        ]);
        return json({
          ok: test.ok,
          model: test.model || null,
          keyPrefix: key.slice(0, 6) + "...",
          errors: test.errors || [],
        });
      }

      // Ghion Assistant Endpoint
      if (path === "/api/assistant" && method === "POST") {
        const body = await request.json();
        const message = (body.message || "").trim();
        const history = Array.isArray(body.history) ? body.history.slice(-20) : [];
        const user = body.user || {};
        const userName = user.name || "እንግዳ";
        const userId = user.id || "Unknown";
        const username = user.username ? `@${user.username}` : "የለም";

        if (!message) return json({ error: "መልዕክት አልተጻፈም" }, 400);

        const wantsAdmin = /admin|አድሚን|አሰልጣኝ|አናግሩኝ|ስልክ|መገናኘት|ዋጋ|ክፍያ/i.test(message);
        let adminNotified = false;
        if (wantsAdmin && env.TELEGRAM_BOT_TOKEN && env.ADMIN_CHAT_ID) {
          const alertText =
            `📩 *ከGhion GYM Assistant መልዕክት*\n` +
            `• ስም: ${userName}\n` +
            `• User ID: \`${userId}\`\n` +
            `• Username: ${username}\n` +
            `• መልዕክት: ${message}`;
          await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: env.ADMIN_CHAT_ID,
              text: alertText,
              parse_mode: "Markdown",
            }),
          }).catch(() => {});
          adminNotified = true;
        }

        const apiKey = (env.GEMINI_API_KEY || "").trim();
        if (apiKey) {
          const systemPrompt =
            `You are "Ghion Assistant", the official smart assistant for Ghion GYM Trainer. ` +
            `RULES:\n` +
            `1. Answer ANY question accurately, thoughtfully, and directly—whether about fitness, nutrition, health, statistics, science, or general world knowledge.\n` +
            `2. Always reply in the exact language the user writes in (Amharic/አማርኛ if they write Amharic, English if English).\n` +
            `3. Remember and reference up to the last 20 messages in this conversation.\n` +
            `4. Address the user naturally by name ("${userName}").\n` +
            `5. Do not mention backend systems, APIs, or technical implementation details.\n` +
            `6. If the user asks to contact the Admin/Trainer, confirm their message has been forwarded to Ghion GYM Admin.`;

          // Build clean alternating contents from history (ignore old fallback lines)
          const cleanHistory = history.filter(
            (h) =>
              h &&
              h.content &&
              !String(h.content).includes("AI Studio") &&
              !String(h.content).includes("እባክዎ ጥያቄዎን በድጋሚ ይሞክሩ")
          );
          const contents = cleanHistory.map((h) => ({
            role: h.role === "assistant" ? "model" : "user",
            parts: [{ text: String(h.content) }],
          }));
          contents.push({ role: "user", parts: [{ text: message }] });

          const result = await callGemini(apiKey, systemPrompt, contents);
          if (result.ok) {
            return json({ ok: true, reply: result.text, adminNotified });
          }
        }

        let fallback = `ሰላም ${userName}! መልዕክትዎ ደርሶናል። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ።`;
        if (wantsAdmin) {
          fallback = `ሰላም ${userName}! መልዕክትዎን ወደ **Ghion GYM Admin** አስተላልፌያለሁ። በቅርቡ ያነጋግርዎታል!`;
        }
        return json({ ok: true, reply: fallback, adminNotified });
      }

      if (path === "/webhook" && method === "POST") {
        const update = await request.json();
        const msg = update.message;
        if (msg && msg.chat && env.TELEGRAM_BOT_TOKEN) {
          const miniAppUrl = env.MINI_APP_URL || url.origin;
          await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: msg.chat.id,
              text: "💪 *እንኳን ወደ Ghion GYM Trainer በደህና መጡ!*\n\nለመጀመር ከታች ያለውን ቁልፍ ይጫኑ።",
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [[{ text: "🏋️ Ghion GYM ክፈት", web_app: { url: miniAppUrl } }]],
              },
            }),
          });
        }
        return json({ ok: true });
      }

      if (env.ASSETS) return env.ASSETS.fetch(request);
      return json({ status: "ok", app: "Ghion GYM Trainer" });
    } catch (err) {
      return json({ error: err.message || "ስህተት ተፈጥሯል" }, 500);
    }
  },
};
