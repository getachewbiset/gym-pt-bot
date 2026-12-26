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

function calcBMI(weightKg, heightInput) {
  const w = Number(weightKg);
  let h = Number(heightInput);
  if (!w || !h || h <= 0) return null;
  // ቁመቱ በሜትር (<3) ከገባ ወይም በሴንቲሜትር (>=3) ከገባ በራስ-ሰር ይለያል
  const hMeters = h < 3 ? h : h / 100;
  return Number((w / (hMeters * hMeters)).toFixed(1));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    try {
      // 1. Health Check
      if (path === "/api/health") {
        return json({
          status: "ok",
          app: "Ghion GYM Trainer",
          message: "ሰርቨሩ በትክክል እየሰራ ነው!",
        });
      }

      // 2. GYM Assistant (Google AI Studio Gemini API + 20-message context)
      if (path === "/api/assistant" && method === "POST") {
        const body = await request.json();
        const message = (body.message || "").trim();
        const history = Array.isArray(body.history) ? body.history.slice(-20) : [];
        const user = body.user || {};
        const userName = user.name || "እንግዳ";
        const userId = user.id || "Unknown";
        const username = user.username ? `@${user.username}` : "የለም";

        if (!message) return json({ error: "መልዕክት አልተጻፈም" }, 400);

        // Admin ማግኘት ከፈለጉ ወደ Telegram Admin መልዕክት መላክ
        const wantsAdmin = /admin|አድሚን|አሰልጣኝ|አናግሩኝ|ስልክ|መገናኘት/i.test(message);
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

        // Gemini API ካለ በቀጥታ ከGoogle AI Studio መመለስ
        if (env.GEMINI_API_KEY) {
          const systemPrompt =
            `You are "GYM Assistant", the intelligent official AI coach and customer support assistant for "Ghion GYM Trainer". ` +
            `Always respond in the exact language the user writes in (primarily Amharic/አማርኛ if they write in Amharic, English if English). ` +
            `You know the current user: Name="${userName}", UserID="${userId}", Username="${username}". ` +
            `Give accurate, practical, motivating advice on bodybuilding, weight gain/loss, rehabilitation/health recovery, nutrition, recovery/sleep, and Ghion GYM services. ` +
            `Reference previous messages in the conversation naturally. If the user asks to contact the Admin/Trainer, confirm their request has been noted and forwarded to Ghion GYM Admin.`;

          const contents = history.map((h) => ({
            role: h.role === "assistant" ? "model" : "user",
            parts: [{ text: String(h.content || "") }],
          }));
          contents.push({ role: "user", parts: [{ text: message }] });

          const gemRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${env.GEMINI_API_KEY}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: systemPrompt }] },
                contents,
                generationConfig: { temperature: 0.7, maxOutputTokens: 800 },
              }),
            }
          );

          if (gemRes.ok) {
            const gemData = await gemRes.json();
            const reply =
              gemData?.candidates?.[0]?.content?.parts?.[0]?.text ||
              "ይቅርታ፣ ምላሽ ማዘጋጀት አልተቻለም። እባክዎ ደግመው ይሞክሩ።";
            return json({ ok: true, reply, adminNotified, source: "gemini" });
          }
        }

        // Fallback (API Key ገና ካልተገናኘ ብልህ ምላሽ)
        let reply =
          `ሰላም ${userName}! እኔ የ**Ghion GYM Assistant** ነኝ። ` +
          `የላኩትን መልዕክት ("${message}") ተቀብያለሁ። ` +
          `ሙሉ የAI Studio (Gemini API) ትስስር ሲነቃ በጥልቀት እና በተሻለ ሁኔታ እመልስልዎታለሁ።`;
        if (wantsAdmin) {
          reply += `\n\n✅ አድሚንን (Ghion GYM Trainer) ለማግኘት የጠየቁት ጥያቄ ተመዝግቧል።`;
        }
        return json({ ok: true, reply, adminNotified, source: "fallback" });
      }

      // 3. Telegram Bot Webhook
      if (path === "/webhook" && method === "POST") {
        const update = await request.json();
        const msg = update.message;
        if (msg && msg.chat && env.TELEGRAM_BOT_TOKEN) {
          const chatId = msg.chat.id;
          const miniAppUrl = env.MINI_APP_URL || url.origin;
          const replyText =
            "💪 *እንኳን ወደ Ghion GYM Trainer በደህና መጡ!*\n\n" +
            "የሰልጣኞች ምዝገባ፣ የአመጋገብና የልምምድ እቅድ፣ Excel ሪፖርት፣ ሚዲያ ማዕከል እና **GYM Assistant**ን ለመጠቀም ከታች ያለውን ቁልፍ ይጫኑ።";

          await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text: replyText,
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [[{ text: "🏋️ Ghion GYM ክፈት", web_app: { url: miniAppUrl } }]],
              },
            }),
          });
        }
        return json({ ok: true });
      }

      // 4. Static Assets (public/index.html)
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }

      return json({ status: "ok", app: "Ghion GYM Trainer" });
    } catch (err) {
      return json({ error: err.message || "የሰርቨር ስህተት" }, 500);
    }
  },
};
