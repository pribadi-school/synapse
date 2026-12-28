-- Meeting Rooms. A room, a meeting day and an agenda point are each one small document.
CREATE TABLE meet_docs (
  id VARCHAR(90) PRIMARY KEY,
  room VARCHAR(16) NOT NULL,
  kind ENUM('room','s','item') NOT NULL,
  data MEDIUMTEXT NOT NULL,
  KEY (room, kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE meet_images (
  id VARCHAR(16) PRIMARY KEY,
  room VARCHAR(16) NOT NULL,
  item VARCHAR(90) NOT NULL,
  user_id VARCHAR(16) NULL,
  data MEDIUMBLOB NOT NULL,
  KEY (item),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Which task came from which follow-up, so progress shows in the minutes.
CREATE TABLE meet_tasks (
  task_id VARCHAR(16) PRIMARY KEY,
  room VARCHAR(16) NOT NULL,
  item VARCHAR(90) NOT NULL,
  day DATE NOT NULL,
  KEY (room), KEY (item),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE meet_rev (id TINYINT PRIMARY KEY, rev BIGINT NOT NULL) ENGINE=InnoDB;
INSERT INTO meet_rev VALUES (1, 1);

ALTER TABLE projects
  ADD goal VARCHAR(600) NOT NULL DEFAULT '',
  ADD lead_id VARCHAR(16) NULL,
  ADD start_day DATE NULL,
  ADD due_day DATE NULL,
  ADD status ENUM('track','risk','done') NOT NULL DEFAULT 'track';
