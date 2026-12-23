-- Phone notifications (Web Push): each device that pressed Allow, the server's signing keys, and what was already sent.
CREATE TABLE push_subs (
  endpoint_hash CHAR(64) PRIMARY KEY,
  user_id VARCHAR(16) NOT NULL,
  endpoint VARCHAR(1000) NOT NULL,
  p256dh VARCHAR(100) NOT NULL,
  auth VARCHAR(40) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE push_keys (
  id TINYINT PRIMARY KEY,
  public_key VARCHAR(100) NOT NULL,
  private_key VARCHAR(300) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE push_sent (
  k VARCHAR(120) PRIMARY KEY,
  at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE notifs ADD COLUMN pushed TINYINT(1) NOT NULL DEFAULT 0, ADD KEY (pushed);
UPDATE notifs SET pushed = 1;
