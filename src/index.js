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

function calcBMI(weightKg, heightCm) {
  if (!weightKg || !heightCm || heightCm <= 0) return null;
  const h = heightCm / 100;
  return Number((weightKg / (h * h)).toFixed(1));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // Handle CORS preflight
    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    try {
      // 1. Health Check
      if (path === "/" || path === "/api/health") {
        return json({
          status: "ok",
          app: env.APP_NAME || "የጂም ፐርሰናል ትሬነር ቦት",
          message: "ሰርቨሩ በትክክል እየሰራ ነው!",
        });
      }

      // 2. Telegram Bot Webhook
      if (path === "/webhook" && method === "POST") {
        const update = await request.json();
        const msg = update.message;
        if (msg && msg.chat && env.TELEGRAM_BOT_TOKEN) {
          const chatId = msg.chat.id;
          const text = (msg.text || "").trim();
          const miniAppUrl = env.MINI_APP_URL || url.origin;

          let replyText =
            "💪 *እንኳን ወደ ጂም ፐርሰናል ትሬነር ቦት በደህና መጡ!*\n\n" +
            "የሰልጣኞች ምዝገባ፣ የልምምድ እቅድ፣ የክትትል ፎርም፣ Excel Export እና የፎቶ/ቪዲዮ ማዕከሉን ለመጠቀም ከታች ያለውን ቁልፍ ይጫኑ።";

          if (text === "/help") {
            replyText =
              "📌 *እገዛ*\n" +
              "• /start - ዋናውን Mini App ለመክፈት\n" +
              "• /help - መመሪያ ለማየት\n\n" +
              "ነባሪ የአሰልጣኝ መግቢያ PIN: `1234`";
          }

          await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text: replyText,
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "🏋️ Mini App ክፈት", web_app: { url: miniAppUrl } }],
                ],
              },
            }),
          });
        }
        return json({ ok: true });
      }

      // 3. Auth / Login (PIN check)
      if (path === "/api/login" && method === "POST") {
        const { pin } = await request.json();
        if (!pin) return json({ error: "እባክዎ PIN ያስገቡ" }, 400);

        const user = await env.DB.prepare(
          "SELECT id, telegram_id, role, full_name FROM users WHERE pin_hash = ? LIMIT 1"
        )
          .bind(String(pin))
          .first();

        if (!user) return json({ error: "የተሳሳተ PIN ነው!" }, 401);
        return json({ ok: true, user });
      }

      // 4. Dashboard Stats
      if (path === "/api/stats" && method === "GET") {
        const trainees = await env.DB.prepare("SELECT COUNT(*) as count FROM trainees").first();
        const plans = await env.DB.prepare("SELECT COUNT(*) as count FROM workout_plans").first();
        const logs = await env.DB.prepare("SELECT COUNT(*) as count FROM progress_logs").first();
        const media = await env.DB.prepare("SELECT COUNT(*) as count FROM media_files").first();
        return json({
          trainees: trainees?.count || 0,
          plans: plans?.count || 0,
          logs: logs?.count || 0,
          media: media?.count || 0,
        });
      }

      // 5. Trainees CRUD
      if (path === "/api/trainees" && method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT * FROM trainees ORDER BY id DESC"
        ).all();
        const enriched = results.map((t) => ({
          ...t,
          bmi: calcBMI(t.weight_kg, t.height_cm),
        }));
        return json({ ok: true, data: enriched });
      }

      if (path === "/api/trainees" && method === "POST") {
        const b = await request.json();
        if (!b.full_name) return json({ error: "ስም መሞላት አለበት" }, 400);
        const res = await env.DB.prepare(
          `INSERT INTO trainees (full_name, phone, height_cm, weight_kg, goal, level, status)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            b.full_name,
            b.phone || "",
            b.height_cm ? Number(b.height_cm) : null,
            b.weight_kg ? Number(b.weight_kg) : null,
            b.goal || "ጡንቻ መገንባት",
            b.level || "beginner",
            b.status || "active"
          )
          .run();
        return json({ ok: true, id: res.meta.last_row_id }, 201);
      }

      const traineeMatch = path.match(/^\/api\/trainees\/(\d+)$/);
      if (traineeMatch) {
        const id = Number(traineeMatch[1]);
        if (method === "PUT") {
          const b = await request.json();
          await env.DB.prepare(
            `UPDATE trainees SET full_name=?, phone=?, height_cm=?, weight_kg=?, goal=?, level=?, status=?
             WHERE id=?`
          )
            .bind(
              b.full_name,
              b.phone || "",
              b.height_cm ? Number(b.height_cm) : null,
              b.weight_kg ? Number(b.weight_kg) : null,
              b.goal || "",
              b.level || "beginner",
              b.status || "active",
              id
            )
            .run();
          return json({ ok: true });
        }
        if (method === "DELETE") {
          await env.DB.prepare("DELETE FROM trainees WHERE id=?").bind(id).run();
          return json({ ok: true });
        }
      }

      // 6. Workout Plans CRUD
      if (path === "/api/plans" && method === "GET") {
        const { results } = await env.DB.prepare(
          `SELECT p.*, t.full_name as trainee_name
           FROM workout_plans p
           LEFT JOIN trainees t ON p.trainee_id = t.id
           ORDER BY p.id DESC`
        ).all();
        return json({ ok: true, data: results });
      }

      if (path === "/api/plans" && method === "POST") {
        const b = await request.json();
        if (!b.title) return json({ error: "የእቅድ ርዕስ መሞላት አለበት" }, 400);
        const res = await env.DB.prepare(
          `INSERT INTO workout_plans (trainee_id, title, level, schedule_day, exercises_json, notes)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
          .bind(
            b.trainee_id ? Number(b.trainee_id) : null,
            b.title,
            b.level || "beginner",
            b.schedule_day || "ሰኞ",
            typeof b.exercises_json === "string"
              ? b.exercises_json
              : JSON.stringify(b.exercises_json || []),
            b.notes || ""
          )
          .run();
        return json({ ok: true, id: res.meta.last_row_id }, 201);
      }

      const planMatch = path.match(/^\/api\/plans\/(\d+)$/);
      if (planMatch && method === "DELETE") {
        await env.DB.prepare("DELETE FROM workout_plans WHERE id=?")
          .bind(Number(planMatch[1]))
          .run();
        return json({ ok: true });
      }

      // 7. Progress & Attendance Logs
      if (path === "/api/logs" && method === "GET") {
        const { results } = await env.DB.prepare(
          `SELECT l.*, t.full_name as trainee_name
           FROM progress_logs l
           LEFT JOIN trainees t ON l.trainee_id = t.id
           ORDER BY l.id DESC LIMIT 200`
        ).all();
        return json({ ok: true, data: results });
      }

      if (path === "/api/logs" && method === "POST") {
        const b = await request.json();
        if (!b.trainee_id) return json({ error: "ሰልጣኝ ይምረጡ" }, 400);
        const res = await env.DB.prepare(
          `INSERT INTO progress_logs (trainee_id, log_date, weight_kg, attendance, notes)
           VALUES (?, ?, ?, ?, ?)`
        )
          .bind(
            Number(b.trainee_id),
            b.log_date || new Date().toISOString().slice(0, 10),
            b.weight_kg ? Number(b.weight_kg) : null,
            b.attendance !== undefined ? Number(b.attendance) : 1,
            b.notes || ""
          )
          .run();
        return json({ ok: true, id: res.meta.last_row_id }, 201);
      }

      // 8. Media Hub (Cloudflare R2)
      if (path === "/api/media" && method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT * FROM media_files ORDER BY id DESC"
        ).all();
        return json({ ok: true, data: results });
      }

      if (path === "/api/media" && method === "POST") {
        const formData = await request.formData();
        const file = formData.get("file");
        const title = formData.get("title") || "አዲስ ሚዲያ";
        const category = formData.get("category") || "አጠቃላይ";
        if (!file) return json({ error: "ፋይል አልተመረጠም" }, 400);

        const ext = (file.name || "bin").split(".").pop();
        const r2Key = `media/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const fileType = (file.type || "").startsWith("video") ? "video" : "image";

        await env.MEDIA.put(r2Key, file.stream(), {
          httpMetadata: { contentType: file.type || "application/octet-stream" },
        });

        const res = await env.DB.prepare(
          "INSERT INTO media_files (title, file_type, r2_key, category) VALUES (?, ?, ?, ?)"
        )
          .bind(title, fileType, r2Key, category)
          .run();

        return json({ ok: true, id: res.meta.last_row_id, r2_key: r2Key }, 201);
      }

      const mediaFileMatch = path.match(/^\/api\/media\/file\/(.+)$/);
      if (mediaFileMatch && method === "GET") {
        const key = decodeURIComponent(mediaFileMatch[1]);
        const obj = await env.MEDIA.get(key);
        if (!obj) return json({ error: "ፋይሉ አልተገኘም" }, 404);
        const headers = new Headers(CORS_HEADERS);
        obj.writeHttpMetadata(headers);
        headers.set("etag", obj.httpEtag);
        return new Response(obj.body, { headers });
      }

      const mediaDeleteMatch = path.match(/^\/api\/media\/(\d+)$/);
      if (mediaDeleteMatch && method === "DELETE") {
        const id = Number(mediaDeleteMatch[1]);
        const row = await env.DB.prepare("SELECT r2_key FROM media_files WHERE id=?")
          .bind(id)
          .first();
        if (row?.r2_key) await env.MEDIA.delete(row.r2_key);
        await env.DB.prepare("DELETE FROM media_files WHERE id=?").bind(id).run();
        return json({ ok: true });
      }

      return json({ error: "መንገዱ አልተገኘም (404)" }, 404);
    } catch (err) {
      return json({ error: err.message || "የሰርቨር ስህተት" }, 500);
    }
  },
};
