-- Class scenes: website rules for one class for a set time. A scene without an owner belongs to the school.
CREATE TABLE scenes (id VARCHAR(16) PRIMARY KEY, name VARCHAR(80) NOT NULL, mode VARCHAR(5) NOT NULL, sites TEXT NOT NULL, owner_id VARCHAR(16) NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO scenes (id, name, mode, sites) VALUES ('ease', 'EASE', 'allow', 'latihan.id pribadidepok.edunav.net');
-- One row while a class has a scene running; ending it removes the row. Times are milliseconds since 1970.
CREATE TABLE class_scenes (org_unit_id VARCHAR(64) PRIMARY KEY, class VARCHAR(80) NOT NULL, scene VARCHAR(80) NOT NULL, ends_at BIGINT NOT NULL, started_at BIGINT NOT NULL, by_name VARCHAR(150) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
