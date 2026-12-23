-- Every new discussion room is about one book in the library. A post may carry a passage shared from it,
-- and may be a reply to another post.
ALTER TABLE rooms ADD book_id VARCHAR(16) NULL, ADD book_title VARCHAR(200) NOT NULL DEFAULT '',
  ADD FOREIGN KEY (book_id) REFERENCES library_books(id) ON DELETE SET NULL;
ALTER TABLE room_posts ADD reply_to INT UNSIGNED NULL, ADD quote VARCHAR(2000) NOT NULL DEFAULT '',
  ADD mark_kind VARCHAR(10) NOT NULL DEFAULT '', ADD chapter INT NOT NULL DEFAULT 0,
  ADD start_at INT NOT NULL DEFAULT 0, ADD end_at INT NOT NULL DEFAULT 0,
  ADD FOREIGN KEY (reply_to) REFERENCES room_posts(id) ON DELETE CASCADE;
