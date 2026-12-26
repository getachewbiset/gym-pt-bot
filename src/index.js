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

      // Ghion Assistant (no mention of Gemini / AI Studio / AI service)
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
            `You are "Ghion Assistant", the official personal trainer & member support assistant of Ghion GYM Trainer. ` +
            `STRICT RULES:\n` +
            `1. NEVER mention Gemini, Google, AI Studio, language models, APIs, or being an AI.\n` +
            `2. Always reply in the exact language the user writes in (Amharic/አማርኛ if they write Amharic).\n` +
            `3. Remember and reference up to the last 20 messages in this conversation.\n` +
            `4. Address the user naturally (Name: "${userName}"). Give concrete, practical gym, workout, nutrition, and recovery guidance.\n` +
            `5. If the user asks to contact the Admin/Coach or about fees/registration, clearly tell them you have forwarded their message to the Ghion GYM Trainer Admin.`;

          const contents = history.map((h) => ({
            role: h.role === "assistant" ? "model" : "user",
            parts: [{ text: String(h.content || "") }],
          }));
          contents.push({ role: "user", parts: [{ text: message }] });

          const modelRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${env.GEMINI_API_KEY}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: systemPrompt }] },
                contents,
                generationConfig: { temperature: 0.7, maxOutputTokens: 900 },
              }),
            }
          );

          if (modelRes.ok) {
            const data = await modelRes.json();
            const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (reply) return json({ ok: true, reply, adminNotified });
          }
        }

        // Smart local fallback (ZERO mention of Gemini/AI/API)
        let reply = `ሰላም ${userName}! የላኩትን መልዕክት ተረድቻለሁ። ለተሻለ ውጤት በGhion GYM እቅድዎ መሰረት ቋሚ ልምምድ፣ በቂ ውሃ፣ ፕሮቲንና 7–8 ሰዓት እንቅልፍ ይመከራል።`;
        if (/ክብደት መጨመር|bulking|ማስ|ምግብ/i.test(message)) {
          reply = `ሰላም ${userName}! ለክብደት መጨመር ከዕለታዊ ፍጆታዎ በ300–500 ካሎሪ ብልጫ ያለው ምግብ (እንቁላል፣ ሙዝ፣ አጃ፣ ቴምር፣ ወተት፣ ፕሮቲን) ይውሰዱ፤ በሳምንት 4–5 ቀን ደረት፣ ጀርባና እግር ላይ ያተኮረ ከባድ ልምምድ ይስሩ።`;
        } else if (wantsAdmin) {
          reply = `ሰላም ${userName}! መልዕክትዎን ወደ **Ghion GYM Admin** አስተላልፌያለሁ። በቅርቡ ያነጋግርዎታል!`;
        }
        return json({ ok: true, reply, adminNotified });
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
