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

async function askLanguageEngine(apiKey, systemPrompt, contents) {
  const models = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"];
  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { temperature: 0.7, maxOutputTokens: 1000 },
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text && text.trim()) return text.trim();
      }
    } catch (e) {
      // try next model
    }
  }
  return null;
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
            body: JSON.stringify({ chat_id: env.ADMIN_CHAT_ID, text: alertText, parse_mode: "Markdown" }),
          }).catch(() => {});
          adminNotified = true;
        }

        if (env.GEMINI_API_KEY) {
          const systemPrompt =
            `You are "Ghion Assistant", the official knowledgeable assistant of Ghion GYM Trainer. ` +
            `RULES:\n` +
            `1. NEVER mention Gemini, Google, AI Studio, language models, APIs, or being an AI.\n` +
            `2. Answer ANY question the user asks—whether about gym, fitness, nutrition, health, science, world facts, statistics, or daily life—accurately, clearly, and thoroughly.\n` +
            `3. Always reply in the exact language the user writes in (Amharic/አማርኛ if they write Amharic, English if English).\n` +
            `4. Remember and reference up to the last 20 messages in this conversation.\n` +
            `5. Address the user naturally (Name: "${userName}").\n` +
            `6. If the user asks to contact the Ghion GYM Admin/Trainer, confirm their message has been forwarded.`;

          const contents = history.map((h) => ({
            role: h.role === "assistant" ? "model" : "user",
            parts: [{ text: String(h.content || "") }],
          }));
          contents.push({ role: "user", parts: [{ text: message }] });

          const reply = await askLanguageEngine(env.GEMINI_API_KEY, systemPrompt, contents);
          if (reply) return json({ ok: true, reply, adminNotified });
        }

        let fallback = `ሰላም ${userName}! መልዕክትዎ ደርሶናል። እባክዎ ጥያቄዎን በድጋሚ ይሞክሩ ወይም ስለ ልምምድና አመጋገብ በዝርዝር ይጠይቁን።`;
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
              reply_markup: { inline_keyboard: [[{ text: "🏋️ Ghion GYM ክፈት", web_app: { url: miniAppUrl } }]] },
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
