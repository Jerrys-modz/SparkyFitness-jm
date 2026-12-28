-- The custom widgets a person built (iPhone, Settings > App Settings > Widgets),
-- kept on the account so an AI assistant can make and change them and every one of
-- the person's phones shows them. `layout` is a shared WidgetLayout validated by the
-- API; NULL means the widget was deleted, which is remembered so a phone that was
-- away does not bring it back. Personal, so owner-only.
CREATE TABLE IF NOT EXISTS public.widget_layouts (
    user_id UUID NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    layout JSONB,
    changed_at BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, id),
    CONSTRAINT widget_layouts_id_check CHECK (char_length(id) BETWEEN 1 AND 64),
    CONSTRAINT widget_layouts_layout_check CHECK (layout IS NULL OR jsonb_typeof(layout) = 'object')
);

COMMENT ON TABLE public.widget_layouts IS
  'Custom widgets a person built, shared by their phones and the AI tools. Owner-only.';
COMMENT ON COLUMN public.widget_layouts.changed_at IS
  'Epoch milliseconds of the last edit or the deletion, set by whichever phone or tool made it. The newest change wins.';
