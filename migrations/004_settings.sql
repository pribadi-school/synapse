-- Small settings an administrator fills in on screen (values are sealed with APP_KEY).
CREATE TABLE app_settings (name VARCHAR(40) PRIMARY KEY, value TEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
