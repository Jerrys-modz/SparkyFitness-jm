-- Migration: Create calendar_feeds, a person's private calendar link to their
-- planned workouts.
-- Date: 2026-12-27

-- One link per person. Only the SHA-256 of the secret is stored, so the link
-- itself is shown once and can be replaced but never read back.
CREATE TABLE IF NOT EXISTS public.calendar_feeds (
    user_id UUID NOT NULL PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
    secret_hash TEXT NOT NULL,
    include VARCHAR(10) NOT NULL DEFAULT 'both',
    hide_details BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_read_at TIMESTAMPTZ,
    last_read_by VARCHAR(10),
    CONSTRAINT calendar_feeds_secret_hash_key UNIQUE (secret_hash),
    CONSTRAINT calendar_feeds_include_check
      CHECK (include IN ('both', 'runs', 'lifts')),
    CONSTRAINT calendar_feeds_last_read_by_check
      CHECK (last_read_by IN ('google', 'apple', 'outlook', 'other'))
);
