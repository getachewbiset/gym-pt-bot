# 💪 የጂም ፐርሰናል ትሬነር ቦት እና Mini App (360° Pro)

ሙሉ በሙሉ በነፃ (Cloudflare Workers + D1 + R2 + Pages) ላይ የሚሰራ ዘመናዊ የቴሌግራም ቦት እና Mini App።

## ዋና ባህሪያት
- **PIN መግቢያ (Admin Login):** ነባሪ PIN `1234`
- **Dashboard & Analytics:** የሰልጣኞች ብዛት፣ የልምምድ እቅዶች እና Interactive `Chart.js` ግራፎች
- **Built-in Excel Grid:** በአፑ ውስጥ የተገነባ የሰልጣኞች መመዝገቢያ፣ ማስተካከያ (Edit) እና መደለቻ (Delete) ሰንጠረዥ + `.xlsx` Export
- **All-Type Gym Sports & Plans:** ሳምንታዊ፣ ወርሃዊ እና እለታዊ እቅድ መፍጠሪያ
- **Media Hub:** ፎቶና አጫጭር ቪዲዮዎችን ወደ Cloudflare R2 መጫኛ
- **AI Coach & Messaging:** አብሮ የተገነባ AI አሰልጣኝ እና የመልዕክት ማስተላለፊያ

## GitHub Secrets (ለአውቶማቲክ Deploy)
GitHub Repository -> **Settings -> Secrets and variables -> Actions** ውስጥ እነዚህን ያስገቡ፦
1. `CLOUDFLARE_API_TOKEN`
2. `CLOUDFLARE_ACCOUNT_ID`
3. `TELEGRAM_BOT_TOKEN`
