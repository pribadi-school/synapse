-- Reminders are kept in the Inbox too; `link` says which page a tap opens. Medication lines are stored sealed.
ALTER TABLE notifs ADD COLUMN link VARCHAR(16) NULL;
