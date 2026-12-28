-- Demo customer accounts (worker/account/). Times are Unix seconds. Session tokens, backup
-- codes, PINs and reset links are stored only as hashes, so a copy of this database can't be
-- used to sign in.

-- People type their name to sign in with a password, so two accounts can't share one.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX users_by_name ON users (lower(name));

-- hash holds the method, its settings, the salt and the result (worker/account/hasher.js).
CREATE TABLE passwords (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  hash TEXT NOT NULL,
  changed_at INTEGER NOT NULL
);

-- Password tries for one username, whether or not it exists, or for one network.
CREATE TABLE password_tries (
  username TEXT PRIMARY KEY,
  tries INTEGER NOT NULL,
  started_at INTEGER NOT NULL
);

-- Only the public half of a passkey. The private half never leaves the device.
CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL,
  transports TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL
);
CREATE INDEX passkeys_by_user ON passkeys (user_id);

CREATE TABLE recovery_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  used_at INTEGER
);
CREATE INDEX recovery_codes_by_user ON recovery_codes (user_id);

-- Authenticator app codes, which are optional. The secret has to be readable to check a code,
-- but it is only asked for after a password or passkey, so it can't sign in by itself.
-- confirmed_at is empty until the first right code. last_step is the 30-second step of the
-- last code used, so no code works twice.
CREATE TABLE authenticators (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  secret TEXT NOT NULL,
  confirmed_at INTEGER,
  last_step INTEGER NOT NULL DEFAULT 0
);

-- verified_at: when this session last proved who it is.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  device TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  verified_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_by_user ON sessions (user_id);
CREATE INDEX sessions_by_expiry ON sessions (expires_at);

-- Browsers that signed in before, to notice a new one.
CREATE TABLE known_devices (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  device_hash TEXT NOT NULL,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, device_hash)
);

-- A sign-in or a new passkey that is halfway through. Each one is deleted when it is answered.
CREATE TABLE challenges (
  token_hash TEXT PRIMARY KEY,
  purpose TEXT NOT NULL,
  challenge TEXT NOT NULL,
  user_id TEXT,
  user_name TEXT,
  tries INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);
CREATE INDEX challenges_by_expiry ON challenges (expires_at);

-- An address counts as confirmed once its owner typed the PIN sent to it. Only then can it
-- sign in or reset a password, so only one account can have it.
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  confirmed_at INTEGER,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX profiles_by_confirmed_email ON profiles (lower(email)) WHERE confirmed_at IS NOT NULL;

CREATE TABLE photos (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  type TEXT NOT NULL,
  data BLOB NOT NULL
);

-- The PIN waiting to be typed. A new one replaces it. The hash hides it from a glance only,
-- but it is short-lived and useless without the account's session.
CREATE TABLE email_pins (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);

-- Links to choose a new password. The token itself is only in the email.
CREATE TABLE reset_links (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX reset_links_by_user ON reset_links (user_id);

-- The account emails of the last day, to stay inside the free plan and not flood anyone.
-- The address and the network that asked are hashes.
CREATE TABLE email_sends (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  address_hash TEXT NOT NULL,
  network_hash TEXT NOT NULL,
  sent_at INTEGER NOT NULL
);
CREATE INDEX email_sends_by_time ON email_sends (sent_at);

-- Projects a person saved, with their own notes. version goes up with every edit, so an
-- old copy on another device can't overwrite a newer one.
CREATE TABLE saved_projects (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  project TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, project)
);

-- Contact messages sent while signed in. The name and email address typed with them are
-- left out: those only go in the email.
CREATE TABLE contact_messages (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX contact_messages_by_user ON contact_messages (user_id);
