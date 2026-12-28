-- Emails to and from a visitor about their contact form message, so the admin page shows all of it in one place.

-- reply_key is in the address a visitor's answer goes to, and says which message it is about. It is made with the first reply.
-- waiting is 1 while their latest answer hasn't been dealt with.
ALTER TABLE inbox ADD COLUMN reply_key TEXT;
ALTER TABLE inbox ADD COLUMN waiting INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX inbox_by_reply_key ON inbox (reply_key);

-- parent_id is the message in inbox. sender is only set when an answer came from another address than the message.
-- email_id is the visitor's own Message-ID, to keep the emails together in their inbox. files has the names of attachments.
CREATE TABLE conversation (
  id INTEGER PRIMARY KEY,
  parent_id INTEGER NOT NULL REFERENCES inbox (id) ON DELETE CASCADE,
  from_visitor INTEGER NOT NULL,
  sender TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  files TEXT NOT NULL DEFAULT '',
  email_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX conversation_by_parent ON conversation (parent_id);
