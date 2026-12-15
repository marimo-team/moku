-- One file records one discovered stream. A null notebook selects the host catalog.
-- Enable foreign_keys on every database connection. Create the schema once.
PRAGMA foreign_keys = ON;
BEGIN;

CREATE TABLE capture (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    host_id TEXT NOT NULL,
    notebook_id TEXT,
    started_at_ms INTEGER NOT NULL
) STRICT;

-- Each upstream connection belongs to the same capture across inspector refreshes.
-- Store the selected filters so a resumed subscription can reproduce them.
CREATE TABLE connection (
    id INTEGER PRIMARY KEY,
    capture_id INTEGER NOT NULL DEFAULT 1 REFERENCES capture(id),
    opened_at_ms INTEGER NOT NULL,
    closed_at_ms INTEGER,
    filters_json TEXT NOT NULL DEFAULT '{}' CHECK (json_type(filters_json) = 'object'),
    resume_cursor TEXT
) STRICT;

-- Append in arrival order. Keep replayed frames even if their host cursor repeats.
-- Phase describes the stream when the frame arrived. A ready frame closes its
-- snapshot or replay, and a reset starts a snapshot on the same connection.
CREATE TABLE event (
    seq INTEGER PRIMARY KEY,
    connection_id INTEGER NOT NULL REFERENCES connection(id),
    received_at_ms INTEGER NOT NULL,
    phase TEXT NOT NULL CHECK (phase IN ('snapshot', 'replay', 'live')),
    kind TEXT NOT NULL,
    host_cursor TEXT,
    data TEXT NOT NULL
) STRICT;

-- Each ordinary SQLite index includes the rowid (seq) as its last key.
CREATE INDEX event_by_connection ON event(connection_id);
CREATE INDEX event_by_kind ON event(kind);
CREATE INDEX event_by_phase ON event(phase);
CREATE INDEX event_by_time ON event(received_at_ms);

-- Insert known references in the same transaction as the frame. One frame can
-- reference several cells, executions, or requests. Unknown kinds still get an event.
CREATE TABLE event_ref (
    ref_kind TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    seq INTEGER NOT NULL REFERENCES event(seq),
    PRIMARY KEY (ref_kind, ref_id, seq)
) STRICT, WITHOUT ROWID;

CREATE INDEX refs_by_event ON event_ref(seq);

PRAGMA user_version = 1;
COMMIT;
