-- Records only their owner may read (Qur'an Tahfiz, Brain Break progress). Stored encrypted; no management view reads this table.
CREATE TABLE private_data (
  user_id VARCHAR(16) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  data MEDIUMTEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, kind),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
