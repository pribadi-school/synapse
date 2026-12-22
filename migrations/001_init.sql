-- Synapse schema. Dates are WIB calendar days; DATETIME columns are UTC.
CREATE TABLE users (
  id VARCHAR(16) PRIMARY KEY,
  google_sub VARCHAR(64) NULL UNIQUE,
  email VARCHAR(190) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  title VARCHAR(150) NOT NULL DEFAULT '',
  role ENUM('teacher','staff','counselor','divhead','leader') NOT NULL DEFAULT 'teacher',
  is_admin TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM('active','suspended') NOT NULL DEFAULT 'active',
  color CHAR(7) NOT NULL DEFAULT '#5463DA',
  picture VARCHAR(500) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at DATETIME NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id VARCHAR(16) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  KEY (user_id), KEY (expires_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE prefs (
  user_id VARCHAR(16) PRIMARY KEY,
  data TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE units (
  id VARCHAR(16) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  parent_id VARCHAR(16) NULL,
  sort INT NOT NULL DEFAULT 0,
  FOREIGN KEY (parent_id) REFERENCES units(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE unit_people (
  unit_id VARCHAR(16) NOT NULL,
  user_id VARCHAR(16) NOT NULL,
  is_head TINYINT(1) NOT NULL DEFAULT 0,
  is_member TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (unit_id, user_id), KEY (user_id),
  FOREIGN KEY (unit_id) REFERENCES units(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE unit_links (
  unit_id VARCHAR(16) NOT NULL,
  link_id VARCHAR(16) NOT NULL,
  PRIMARY KEY (unit_id, link_id),
  FOREIGN KEY (unit_id) REFERENCES units(id) ON DELETE CASCADE,
  FOREIGN KEY (link_id) REFERENCES units(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE projects (
  id VARCHAR(16) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  creator_id VARCHAR(16) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE tasks (
  id VARCHAR(16) PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  descr TEXT NOT NULL,
  creator_id VARCHAR(16) NOT NULL,
  assignee_id VARCHAR(16) NOT NULL,
  unit_id VARCHAR(16) NULL,
  project_id VARCHAR(16) NULL,
  priority ENUM('Low','Medium','High') NOT NULL DEFAULT 'Medium',
  due DATE NOT NULL,
  hours DECIMAL(5,1) NOT NULL DEFAULT 1,
  schedule VARCHAR(16) NOT NULL DEFAULT '',
  reminder VARCHAR(16) NOT NULL DEFAULT '',
  status ENUM('assigned','acknowledged','in_progress','in_review','completed','blocked') NOT NULL,
  progress TINYINT UNSIGNED NOT NULL DEFAULT 0,
  review TINYINT(1) NOT NULL DEFAULT 0,
  shared TINYINT(1) NOT NULL DEFAULT 0,
  completed DATE NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY (assignee_id, status), KEY (creator_id), KEY (project_id),
  FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (unit_id) REFERENCES units(id) ON DELETE SET NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- kind: step (done = checked), link, comment, history
CREATE TABLE task_items (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  task_id VARCHAR(16) NOT NULL,
  kind ENUM('step','link','comment','history') NOT NULL,
  user_id VARCHAR(16) NULL,
  body VARCHAR(1000) NOT NULL,
  done TINYINT(1) NOT NULL DEFAULT 0,
  day DATE NOT NULL,
  KEY (task_id, kind),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE notifs (
  id VARCHAR(16) PRIMARY KEY,
  user_id VARCHAR(16) NOT NULL,
  body VARCHAR(400) NOT NULL,
  task_id VARCHAR(16) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY (user_id, created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE events (
  id VARCHAR(16) PRIMARY KEY,
  user_id VARCHAR(16) NOT NULL,
  title VARCHAR(200) NOT NULL,
  day DATE NOT NULL,
  start_at CHAR(5) NOT NULL,
  end_at CHAR(5) NOT NULL,
  kind ENUM('meeting','class','focus') NOT NULL DEFAULT 'meeting',
  google_id VARCHAR(128) NULL,
  meet_url VARCHAR(300) NOT NULL DEFAULT '',
  KEY (user_id, day),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE books (
  id VARCHAR(16) PRIMARY KEY,
  user_id VARCHAR(16) NOT NULL,
  title VARCHAR(200) NOT NULL,
  author VARCHAR(200) NOT NULL DEFAULT '',
  pages INT NOT NULL,
  page INT NOT NULL DEFAULT 0,
  cat ENUM('reading','want','done') NOT NULL DEFAULT 'reading',
  color CHAR(7) NOT NULL,
  cover MEDIUMTEXT NULL,
  notes TEXT NOT NULL,
  quote VARCHAR(1000) NOT NULL DEFAULT '',
  link VARCHAR(1000) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE book_logs (
  book_id VARCHAR(16) NOT NULL,
  day DATE NOT NULL,
  page INT NOT NULL,
  PRIMARY KEY (book_id, day),
  FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- detail holds the encrypted medication name and dose times
CREATE TABLE habits (
  id VARCHAR(16) PRIMARY KEY,
  user_id VARCHAR(16) NOT NULL,
  slug VARCHAR(16) NOT NULL DEFAULT '',
  name VARCHAR(100) NOT NULL,
  icon VARCHAR(40) NOT NULL DEFAULT 'sparkle',
  target DECIMAL(8,1) NOT NULL,
  unit VARCHAR(30) NOT NULL,
  step DECIMAL(8,1) NOT NULL DEFAULT 1,
  freq ENUM('Daily','Weekly') NOT NULL DEFAULT 'Daily',
  reminder VARCHAR(5) NOT NULL DEFAULT '',
  detail TEXT NULL,
  sort INT NOT NULL DEFAULT 0,
  KEY (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- for weekly habits, day is the Monday of the week
CREATE TABLE habit_logs (
  habit_id VARCHAR(16) NOT NULL,
  day DATE NOT NULL,
  value DECIMAL(8,1) NOT NULL DEFAULT 0,
  met TINYINT(1) NOT NULL DEFAULT 0,
  taken VARCHAR(60) NOT NULL DEFAULT '',
  PRIMARY KEY (habit_id, day),
  FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE targets (
  id VARCHAR(16) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  target INT NOT NULL,
  unit VARCHAR(30) NOT NULL,
  official TINYINT(1) NOT NULL DEFAULT 0,
  sort INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE target_progress (
  user_id VARCHAR(16) NOT NULL,
  target_id VARCHAR(16) NOT NULL,
  week DATE NOT NULL,
  value INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, week, target_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (target_id) REFERENCES targets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE target_acks (
  user_id VARCHAR(16) NOT NULL,
  week DATE NOT NULL,
  PRIMARY KEY (user_id, week),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- content is encrypted JSON {title, body}
CREATE TABLE notes (
  id VARCHAR(16) PRIMARY KEY,
  user_id VARCHAR(16) NOT NULL,
  content MEDIUMTEXT NOT NULL,
  day DATE NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE resources (
  id VARCHAR(16) PRIMARY KEY,
  user_id VARCHAR(16) NOT NULL,
  title VARCHAR(200) NOT NULL,
  url VARCHAR(1000) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- School apps. roles: comma list, empty = everyone. sso_url: where the app starts Synapse sign-in.
CREATE TABLE apps (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  descr VARCHAR(200) NOT NULL DEFAULT '',
  url VARCHAR(300) NOT NULL,
  sso_url VARCHAR(300) NOT NULL DEFAULT '',
  icon VARCHAR(40) NOT NULL DEFAULT 'app-window',
  color CHAR(7) NOT NULL DEFAULT '#5463DA',
  roles VARCHAR(100) NOT NULL DEFAULT '',
  active TINYINT(1) NOT NULL DEFAULT 1,
  sort INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE oauth_clients (
  client_id VARCHAR(40) PRIMARY KEY,
  app_id VARCHAR(32) NOT NULL UNIQUE,
  secret_hash CHAR(64) NOT NULL,
  redirect_uri VARCHAR(300) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (app_id) REFERENCES apps(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE oauth_codes (
  code_hash CHAR(64) PRIMARY KEY,
  client_id VARCHAR(40) NOT NULL,
  user_id VARCHAR(16) NOT NULL,
  redirect_uri VARCHAR(300) NOT NULL,
  nonce VARCHAR(255) NOT NULL DEFAULT '',
  challenge VARCHAR(128) NOT NULL DEFAULT '',
  auth_time INT NOT NULL,
  expires_at DATETIME NOT NULL,
  FOREIGN KEY (client_id) REFERENCES oauth_clients(client_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE signing_keys (
  kid VARCHAR(32) PRIMARY KEY,
  private_enc TEXT NOT NULL,
  public_jwk TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE google_links (
  user_id VARCHAR(16) PRIMARY KEY,
  refresh_enc TEXT NOT NULL,
  scopes TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE audit (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id VARCHAR(16) NULL,
  action VARCHAR(60) NOT NULL,
  detail VARCHAR(300) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO units (id, name, parent_id, sort) VALUES
 ('lead','School Leadership',NULL,0),('es','Elementary School','lead',1),('ms','Middle School','lead',2),('hs','High School','lead',3),
 ('gce','Elementary Guidance','es',4),('gcm','Male MS–HS Guidance','ms',5),('gcf','Female MS–HS Guidance','ms',6),
 ('home','Homeroom Teachers','gcf',7),('teach','Teachers','ms',8),('hod','Head of Departments','lead',9),('it','IT','lead',10),
 ('mkt','Marketing','lead',11),('fac','Head of Facilities','lead',12),('adm','Administration','lead',13),('fo','Front Office','adm',14);
INSERT INTO unit_links (unit_id, link_id) VALUES ('gcm','hs'),('gcf','hs'),('home','ms'),('home','hs'),('teach','hs'),('teach','es');
INSERT INTO targets (id, name, target, unit, official, sort) VALUES
 ('w0','Bismillah',1,'times',0,0),('w1','Al-Quran',20,'times',0,1),('w2','Book 1',20,'pages',1,2),('w3','Book 2',30,'pages',1,3),
 ('w4','Book 3',50,'pages',1,4),('w5','Book 4',133,'pages',1,5),('w6','Tahajjud',1,'times',0,6),('w7','Duha',1,'times',0,7),
 ('w8','Tesbihat',3,'times',0,8),('w9','Ya Latif Ya Allah',129,'times',0,9),('w10','Salawat',100,'times',0,10),('w11','Estagfurullah',100,'times',0,11);
INSERT INTO apps (id, name, descr, url, icon, color, roles, sort) VALUES
 ('ease','EASE','Exam administration','https://ease.pribadidepok.sch.id/','exam','#5463DA','',1),
 ('steam','STEAM Expo','Projects, judging and results','https://steam.pribadidepok.sch.id/teacher','atom','#c2455a','',2),
 ('report','Report App','Reports and parent-teacher consultation','https://report.pribadidepok.sch.id/','file-text','#3d7a5c','',3),
 ('conference','Conference','PDSC online conference','https://conference.pribadidepok.sch.id/speaker','microphone-stage','#7a4fa8','',4),
 ('duty','Duty Board','Daily duty schedule','https://duty.pribadidepok.sch.id/','clipboard-text','#1f7591','',5),
 ('ca','Common Assessment','Assessment schedule','https://pribadidepok.sch.id/ca-schedule','calendar-check','#a8690f','',6),
 ('nexus','Nexus','Assets and facilities','https://nexus.pribadidepok.sch.id/','hard-drives','#4a6a8a','',7),
 ('uniform','Uniform','Uniform orders','https://uniform.pribadidepok.sch.id/','t-shirt','#b9506a','',8),
 ('edureply','EduReply','Message inbox','https://edureply.pribadidepok.sch.id/','chats-circle','#2f8a62','',9),
 ('psb','PSB','New student admission','https://psb.pribadidepok.sch.id/','student','#8a6234','',10);
