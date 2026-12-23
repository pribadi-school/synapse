-- Discussion rooms in the Reading Room, and each reader's own highlights, notes and bookmarks.
CREATE TABLE rooms (
  id VARCHAR(16) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  about VARCHAR(300) NOT NULL DEFAULT '',
  owner_id VARCHAR(16) NOT NULL,
  private TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE room_members (
  room_id VARCHAR(16) NOT NULL,
  user_id VARCHAR(16) NOT NULL,
  PRIMARY KEY (room_id, user_id),
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE room_posts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  room_id VARCHAR(16) NOT NULL,
  user_id VARCHAR(16) NOT NULL,
  body VARCHAR(2000) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY (room_id, id),
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- start_at and end_at: character positions in the chapter for a highlight; a bookmark keeps its place (0 to 1000000) in start_at.
CREATE TABLE book_marks (
  id VARCHAR(16) PRIMARY KEY,
  user_id VARCHAR(16) NOT NULL,
  book VARCHAR(160) NOT NULL,
  chapter INT NOT NULL,
  kind ENUM('highlight','bookmark') NOT NULL,
  start_at INT NOT NULL,
  end_at INT NOT NULL DEFAULT 0,
  body VARCHAR(2000) NOT NULL DEFAULT '',
  note VARCHAR(2000) NOT NULL DEFAULT '',
  color VARCHAR(8) NOT NULL DEFAULT 'yellow',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY (user_id, book),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- The school e-library: uploaded books, readable by all signed-in staff. The files are on the server's disk.
CREATE TABLE library_books (
  id VARCHAR(16) PRIMARY KEY,
  user_id VARCHAR(16) NULL,
  title VARCHAR(200) NOT NULL,
  author VARCHAR(200) NOT NULL DEFAULT '',
  chapters INT NOT NULL DEFAULT 1,
  cover MEDIUMTEXT NULL,
  bytes INT UNSIGNED NOT NULL,
  sha CHAR(64) NOT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
