-- The sender may ask administrators not to be shown their name. The entry still belongs to them, so they see it.
ALTER TABLE feedback ADD COLUMN anonymous TINYINT(1) NOT NULL DEFAULT 0;
