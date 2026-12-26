-- የተጠቃሚዎች እና የአሰልጣኝ መግቢያ (Auth & Security)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT UNIQUE,
  role TEXT DEFAULT 'trainee', -- 'trainer' or 'trainee'
  pin_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- የሰልጣኞች ዝርዝር መረጃ እና መለኪያዎች
CREATE TABLE IF NOT EXISTS trainees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  full_name TEXT NOT NULL,
  phone TEXT,
  height_cm REAL,
  weight_kg REAL,
  goal TEXT, -- ክብደት መጨመር, መቀነስ, ጡንቻ መገንባት
  level TEXT DEFAULT 'beginner', -- beginner, intermediate, advanced
  status TEXT DEFAULT 'active',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- የልምምድ እቅዶች (Plans)
CREATE TABLE IF NOT EXISTS workout_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trainee_id INTEGER,
  title TEXT NOT NULL,
  level TEXT DEFAULT 'beginner',
  schedule_day TEXT, -- ሰኞ, ማክሰኞ, ...
  exercises_json TEXT NOT NULL,
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (trainee_id) REFERENCES trainees(id) ON DELETE CASCADE
);

-- የክትትልና የመገኘት መመዝገቢያ (Logs & Attendance)
CREATE TABLE IF NOT EXISTS progress_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trainee_id INTEGER NOT NULL,
  log_date DATE DEFAULT (date('now')),
  weight_kg REAL,
  attendance INTEGER DEFAULT 1, -- 1 = ተገኝቷል, 0 = አልተገኘም
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (trainee_id) REFERENCES trainees(id) ON DELETE CASCADE
);

-- የፎቶና ቪዲዮ ማከማቻ መረጃ (Media Hub)
CREATE TABLE IF NOT EXISTS media_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  file_type TEXT NOT NULL, -- 'image' or 'video'
  r2_key TEXT NOT NULL,
  category TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ነባሪ አሰልጣኝ (Admin) መፍጠር (PIN: 1234 - በኋላ በMini App መቀየር ይቻላል)
INSERT OR IGNORE INTO users (id, telegram_id, role, pin_hash, full_name)
VALUES (1, 'ADMIN', 'trainer', '1234', 'ዋና አሰልጣኝ');
