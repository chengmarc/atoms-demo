CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '未命名应用',
  latest INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX projects_owner ON projects(owner, updated_at DESC);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL,
  role TEXT NOT NULL,          -- user | agent
  agent TEXT,                  -- planner | engineer | qa
  content TEXT NOT NULL,
  version INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX messages_project ON messages(project_id, id);

CREATE TABLE versions (
  project_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  html TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (project_id, n)
);

-- Data written by generated apps through the localStorage bridge.
CREATE TABLE kv (
  project_id TEXT NOT NULL,
  k TEXT NOT NULL,
  v TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (project_id, k)
);
