-- The student website whitelist now lives in Synapse and is sent straight to Google.
CREATE TABLE whitelist_sites (id INT AUTO_INCREMENT PRIMARY KEY, site VARCHAR(500) NOT NULL UNIQUE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE whitelist_log (id INT AUTO_INCREMENT PRIMARY KEY, at DATETIME NOT NULL, site VARCHAR(500) NOT NULL, result VARCHAR(20) NOT NULL, by_name VARCHAR(150) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DELETE FROM app_settings WHERE name = 'whitelist';
