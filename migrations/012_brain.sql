-- Playing with a colleague in Brain Break: who joined the list, and each two-person match.
CREATE TABLE brain_players (
  user_id VARCHAR(16) PRIMARY KEY,
  joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE brain_matches (
  id VARCHAR(16) PRIMARY KEY,
  game VARCHAR(8) NOT NULL,
  a VARCHAR(16) NOT NULL,
  b VARCHAR(16) NOT NULL,
  status VARCHAR(8) NOT NULL DEFAULT 'invite',
  moves MEDIUMTEXT NOT NULL,
  resigned VARCHAR(16) NULL,
  react_by VARCHAR(16) NULL,
  react_text VARCHAR(20) NULL,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY (a), KEY (b),
  FOREIGN KEY (a) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (b) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
