-- Images drawn by the artist agent; served at /img/<id>.
CREATE TABLE images (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  prompt TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  data BLOB NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX images_project ON images(project_id);

-- Example sites on the home page. Each points at a project generated once
-- by scripts/make-showcase.mjs; visitors remix it instead of regenerating.
CREATE TABLE showcase (
  project_id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  sort INTEGER NOT NULL,
  blurb TEXT NOT NULL
);
