-- People who work on a task together with its assignee, and the members of a project.
CREATE TABLE task_people (
  task_id VARCHAR(16) NOT NULL,
  user_id VARCHAR(16) NOT NULL,
  PRIMARY KEY (task_id, user_id), KEY (user_id),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE project_members (
  project_id VARCHAR(16) NOT NULL,
  user_id VARCHAR(16) NOT NULL,
  PRIMARY KEY (project_id, user_id), KEY (user_id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
