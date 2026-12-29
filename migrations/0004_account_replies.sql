-- Lets people read and answer our replies in their account, not only by email.

-- received_id is the message in inbox that an entry of somebody's own list is about. It is empty once that is deleted.
ALTER TABLE contact_messages ADD COLUMN received_id INTEGER REFERENCES inbox (id) ON DELETE SET NULL;
CREATE INDEX contact_messages_by_received ON contact_messages (received_id);
-- Both copies were saved one right after the other, so the time tells which ones belong together.
UPDATE contact_messages SET received_id = (
  SELECT id FROM inbox WHERE inbox.user_id = contact_messages.user_id AND abs(inbox.created_at - contact_messages.created_at) <= 5
  ORDER BY abs(inbox.created_at - contact_messages.created_at) LIMIT 1
);

-- unread is 1 while the visitor hasn't opened our latest reply in their account.
ALTER TABLE inbox ADD COLUMN unread INTEGER NOT NULL DEFAULT 0;
