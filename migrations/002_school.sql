-- Timetables, private expenses and profile photos.
CREATE TABLE terms (
  id VARCHAR(16) PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  from_day DATE NOT NULL,
  to_day DATE NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO terms (id, name, from_day, to_day) VALUES ('s1','Semester 1','2026-07-01','2026-12-31'), ('s2','Semester 2','2027-01-01','2027-05-31');
CREATE TABLE lessons (
  id VARCHAR(16) PRIMARY KEY,
  user_id VARCHAR(16) NOT NULL,
  term_id VARCHAR(16) NOT NULL,
  day TINYINT NOT NULL,
  first_period TINYINT NOT NULL,
  last_period TINYINT NOT NULL,
  subject VARCHAR(80) NOT NULL,
  cls VARCHAR(40) NOT NULL DEFAULT '',
  kind ENUM('lesson','meeting') NOT NULL DEFAULT 'lesson',
  KEY (user_id, term_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (term_id) REFERENCES terms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Amounts and notes are encrypted, like notes and medication.
CREATE TABLE money_entries (
  id VARCHAR(16) PRIMARY KEY,
  user_id VARCHAR(16) NOT NULL,
  day DATE NOT NULL,
  data TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY (user_id, day),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE money_budgets (
  user_id VARCHAR(16) PRIMARY KEY,
  data TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE user_photos (
  user_id VARCHAR(16) PRIMARY KEY,
  data MEDIUMTEXT NOT NULL,
  version BIGINT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
