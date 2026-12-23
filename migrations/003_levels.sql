-- The school level a person works in, for filtering People and addressing announcements.
ALTER TABLE users ADD COLUMN level ENUM('','sd','smpsma') NOT NULL DEFAULT '';
