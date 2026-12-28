-- Who may open the admin page. Rows only come from .github/workflows/admins.yml, never from the site.
CREATE TABLE admins (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  since INTEGER NOT NULL
);

-- Every contact form message, for the admins to answer. user_id is set when it was sent while
-- signed in. contact_messages holds the sender's own list, which they can clear.
-- status is new, later or answered.
CREATE TABLE inbox (
  id INTEGER PRIMARY KEY,
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at INTEGER NOT NULL
);
CREATE INDEX inbox_by_user ON inbox (user_id);
CREATE INDEX inbox_by_time ON inbox (created_at);

CREATE TABLE saved_replies (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  text TEXT NOT NULL
);

-- One row while new accounts are paused, and none otherwise.
CREATE TABLE sign_ups_paused (
  id INTEGER PRIMARY KEY CHECK (id = 1)
);

-- What admins did, for the activity list. It holds no names: who and what are looked up when it is shown.
CREATE TABLE admin_activity (
  id INTEGER PRIMARY KEY,
  user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  subject TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
