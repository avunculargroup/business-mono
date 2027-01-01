-- ============================================================
-- INTERNAL BUSINESS PLATFORM — SUPABASE SCHEMA v2
-- Bitcoin Treasury Training & Consulting
-- ============================================================
-- READ-ONLY REFERENCE — do not execute directly against a live database.
-- Execution source of truth: supabase/migrations/
-- Migrations are applied automatically on push to main via .github/workflows/migrate.yml
-- Keep this file up to date as a consolidated human-readable snapshot.
-- ============================================================


-- ============================================================
-- EXTENSIONS
-- ============================================================

CREATE EXTENSION IF NOT EXISTS vector;    -- pgvector for embeddings
-- CREATE EXTENSION IF NOT EXISTS pgrouting; -- deferred: enable when path queries needed


-- ============================================================
-- UTILITIES
-- ============================================================

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;


-- ============================================================
-- DISCOVERY ENUMS
-- ============================================================

CREATE TYPE stakeholder_role AS ENUM ('CFO','CEO','HR','Treasury','PeopleOps','Other');
CREATE TYPE trigger_event_type AS ENUM ('FASB_CHANGE','EMPLOYEE_BTC_REQUEST','REGULATORY_UPDATE','OTHER');


-- ============================================================
-- TEAM MEMBERS
-- ============================================================

CREATE TABLE team_members (
  id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'founder',
  signal_number TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- CRM
-- ============================================================

CREATE TABLE companies (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  name          TEXT NOT NULL,
  industry      TEXT,
  size          TEXT,
  country       TEXT,
  website       TEXT,
  linkedin_url  TEXT,
  notes         TEXT,
  source        TEXT DEFAULT 'manual'
                  CHECK (source IN ('manual', 'web', 'coordinator_agent', 'recorder_agent', 'call_transcript')),
  created_by    UUID REFERENCES team_members(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER companies_updated_at
  BEFORE UPDATE ON companies
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


CREATE TABLE contacts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
  first_name      TEXT NOT NULL,
  last_name       TEXT NOT NULL,
  job_title       TEXT,
  email           TEXT,
  phone           TEXT,
  linkedin_url    TEXT,

  pipeline_stage  TEXT NOT NULL DEFAULT 'lead'
                  CHECK (pipeline_stage IN ('lead', 'warm', 'active', 'client', 'dormant')),

  bitcoin_literacy TEXT DEFAULT 'unknown'
                  CHECK (bitcoin_literacy IN ('unknown', 'none', 'basic', 'intermediate', 'advanced')),

  owner_id        UUID REFERENCES team_members(id),
  notes           TEXT,
  tags            TEXT[],
  source          TEXT DEFAULT 'manual'
                  CHECK (source IN ('manual', 'coordinator_agent', 'recorder_agent', 'signal', 'call_transcript', 'fastmail_sync')),
  role            stakeholder_role,
  created_by      UUID REFERENCES team_members(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER contacts_updated_at
  BEFORE UPDATE ON contacts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_contacts_company ON contacts(company_id);
CREATE INDEX idx_contacts_pipeline ON contacts(pipeline_stage);
CREATE INDEX idx_contacts_owner ON contacts(owner_id);


CREATE TABLE interactions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id      UUID REFERENCES contacts(id) ON DELETE CASCADE,
  company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,

  type            TEXT NOT NULL
                  CHECK (type IN ('call', 'email', 'meeting', 'zoom', 'signal', 'linkedin', 'note', 'other')),

  direction       TEXT CHECK (direction IN ('inbound', 'outbound', 'internal')),
  occurred_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  duration_seconds INTEGER,
  participants    TEXT[],

  raw_content     TEXT,
  summary         TEXT,

  extracted_data  JSONB DEFAULT '{}',
  -- Shape: see @platform/shared InteractionExtractedData

  source          TEXT DEFAULT 'manual'
                  CHECK (source IN ('manual', 'coordinator_agent', 'recorder_agent', 'signal', 'call_transcript', 'fastmail_sync')),

  created_by      UUID REFERENCES team_members(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER interactions_updated_at
  BEFORE UPDATE ON interactions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_interactions_contact ON interactions(contact_id);
CREATE INDEX idx_interactions_occurred ON interactions(occurred_at DESC);
CREATE INDEX idx_interactions_type ON interactions(type);


-- ============================================================
-- TASKS & PROJECTS
-- ============================================================

CREATE TABLE projects (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  name              TEXT NOT NULL,
  description       TEXT,
  status            TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active', 'on_hold', 'completed', 'archived')),
  priority          TEXT DEFAULT 'medium'
                    CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  target_date       DATE,
  related_company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
  created_by        UUID REFERENCES team_members(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER projects_updated_at
  BEFORE UPDATE ON projects
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


CREATE TABLE tasks (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  project_id            UUID REFERENCES projects(id) ON DELETE SET NULL,
  parent_task_id        UUID REFERENCES tasks(id) ON DELETE SET NULL,

  title                 TEXT NOT NULL,
  description           TEXT,

  status                TEXT NOT NULL DEFAULT 'todo'
                        CHECK (status IN ('todo', 'in_progress', 'blocked', 'done', 'cancelled')),

  priority              TEXT NOT NULL DEFAULT 'medium'
                        CHECK (priority IN ('low', 'medium', 'high', 'urgent')),

  assigned_to           UUID REFERENCES team_members(id),
  due_date              DATE,
  reminder_at           TIMESTAMPTZ,
  completed_at          TIMESTAMPTZ,

  source                TEXT DEFAULT 'manual'
                        CHECK (source IN ('manual', 'coordinator_agent', 'recorder_agent', 'pm_agent', 'ba_agent', 'content_agent', 'signal')),
  source_interaction_id UUID REFERENCES interactions(id) ON DELETE SET NULL,
  source_activity_id    UUID REFERENCES agent_activity(id) ON DELETE SET NULL,

  related_contact_id    UUID REFERENCES contacts(id) ON DELETE SET NULL,

  tags                  TEXT[],
  created_by            UUID REFERENCES team_members(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER tasks_updated_at
  BEFORE UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_tasks_assigned ON tasks(assigned_to);
CREATE INDEX idx_tasks_status ON tasks(status);
CREATE INDEX idx_tasks_due ON tasks(due_date);
CREATE INDEX idx_tasks_project ON tasks(project_id);
CREATE INDEX idx_tasks_parent ON tasks(parent_task_id);


-- ============================================================
-- CONTENT PIPELINE
-- ============================================================

CREATE TABLE content_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  title           TEXT,
  body            TEXT,

  type            TEXT NOT NULL
                  CHECK (type IN ('linkedin', 'twitter_x', 'newsletter', 'blog', 'email', 'idea')),

  status          TEXT NOT NULL DEFAULT 'idea'
                  CHECK (status IN ('idea', 'draft', 'scheduled', 'published', 'archived')),

  topic_tags      TEXT[],

  scheduled_for   TIMESTAMPTZ,
  published_at    TIMESTAMPTZ,
  published_url   TEXT,

  source          TEXT DEFAULT 'manual'
                  CHECK (source IN ('manual', 'coordinator_agent', 'content_agent', 'archivist_agent')),
  source_interaction_id UUID REFERENCES interactions(id) ON DELETE SET NULL,

  assigned_to     UUID REFERENCES team_members(id),
  created_by      UUID REFERENCES team_members(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER content_items_updated_at
  BEFORE UPDATE ON content_items
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Only the owner of a post's social account (social_accounts.team_member_id)
-- may change its title, body, status, schedule, sign-off or account. Shared
-- when there is no account or the account has no owner (the company account).
-- Skipped when auth.uid() is null, so agents and the service role pass.
-- Full body: 20261225130000_content_lifecycle_ownership.sql.
CREATE FUNCTION content_items_enforce_owner() RETURNS TRIGGER
  LANGUAGE plpgsql SET search_path = public AS $$ /* see migration */ $$;
CREATE TRIGGER content_items_enforce_owner
  BEFORE UPDATE ON content_items
  FOR EACH ROW EXECUTE FUNCTION content_items_enforce_owner();

CREATE INDEX idx_content_status ON content_items(status);
CREATE INDEX idx_content_type ON content_items(type);


-- ============================================================
-- BRAND HUB
-- ============================================================

CREATE TABLE brand_assets (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  type          TEXT NOT NULL
                CHECK (type IN ('logo', 'colour_palette', 'typography', 'tone_of_voice',
                                'style_guide', 'template', 'image', 'other')),
  description   TEXT,
  file_url      TEXT,
  content       TEXT,
  is_active     BOOLEAN DEFAULT TRUE,
  created_by    UUID REFERENCES team_members(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER brand_assets_updated_at
  BEFORE UPDATE ON brand_assets
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ============================================================
-- SOCIAL ACCOUNTS & VOICE
-- ============================================================
-- Voice source-of-truth tables (migration 20260605120000). Company voice canon
-- moves out of docs/brand-voice.md into brand_voice (singleton, app-layer
-- enforced); each social_accounts.voice_profile is the per-account application
-- of that canon (umbrella + override). voice_snippets is the embeddable
-- exemplar library. RLS allows authenticated + service_role (agents embed via
-- service_role). See docs/brand-voice-migration-spec.md.

-- Destinations a campaign posts from. A founder on X and on LinkedIn are
-- separate rows. team_member_id is NULL for company accounts.
CREATE TABLE social_accounts (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  platform            TEXT        NOT NULL
                        CHECK (platform IN ('linkedin', 'twitter_x')),
  account_type        TEXT        NOT NULL
                        CHECK (account_type IN ('company', 'founder')),
  display_name        TEXT        NOT NULL,
  handle              TEXT,
  profile_url         TEXT,
  team_member_id      UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  voice_profile       JSONB       NOT NULL DEFAULT '{}'::jsonb,
  is_active           BOOLEAN     NOT NULL DEFAULT TRUE,
  api_credentials_ref TEXT,                              -- Phase 2: secret-store ref only
  created_by          UUID        REFERENCES team_members(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER social_accounts_updated_at
  BEFORE UPDATE ON social_accounts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_social_accounts_platform ON social_accounts(platform);
CREATE INDEX idx_social_accounts_member   ON social_accounts(team_member_id);

-- Singleton company-voice canon (app-layer singleton, like company_profile).
-- profile shares the social_accounts.voice_profile shape. Seeded in Step 3.
CREATE TABLE brand_voice (
  id                          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  profile                     JSONB       NOT NULL DEFAULT '{}'::jsonb,
  mission_summary             TEXT,
  bitcoin_capitalisation_rule TEXT,
  content_policy              JSONB       NOT NULL DEFAULT '{}'::jsonb,  -- topics_endorsed / topics_avoided / aligned_voices / contrarian_views
  version                     TEXT        NOT NULL DEFAULT '1.0',
  is_active                   BOOLEAN     NOT NULL DEFAULT TRUE,
  updated_by                  UUID        REFERENCES team_members(id),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER brand_voice_updated_at
  BEFORE UPDATE ON brand_voice
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Visual canon for generated social images (app-layer singleton, like brand_voice).
-- The image step's LLM writes a brief; buildImagePrompt joins it to this row.
-- prohibited_block is sent to the image model; prohibited_terms feeds the brief
-- linter only. Seeded v1.0 (light, sketch) in 20261108000000_add_brand_visual.sql.
CREATE TABLE brand_visual (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  version               TEXT        NOT NULL DEFAULT '1.0',
  is_active             BOOLEAN     NOT NULL DEFAULT true,
  style_block           TEXT        NOT NULL,
  palette               JSONB       NOT NULL DEFAULT '[]'::jsonb,  -- [{ role, hex, usage }]
  composition_block     TEXT        NOT NULL,
  prohibited_block      TEXT        NOT NULL,
  prohibited_terms      TEXT[]      NOT NULL DEFAULT '{}',
  motifs                JSONB       NOT NULL DEFAULT '[]'::jsonb,  -- [{ key, label, description, use_when, is_active }]; retired as a pick in v1.1
  layouts               JSONB       NOT NULL DEFAULT '[]'::jsonb,  -- [{ key, label, description, is_active }]; v1.1
  style_anchor_paths    TEXT[]      NOT NULL DEFAULT '{}',
  default_aspect_ratio  TEXT        NOT NULL DEFAULT '16:9',
  brand_mark            JSONB       NOT NULL DEFAULT '{"enabled": true, "position": "bottom_right", "height_pct": 9, "margin_pct": 4, "opacity": 1}'::jsonb,
  -- Headline cards (v1.4): card settings, and the paragraph sent only for square art.
  card                  JSONB       NOT NULL DEFAULT '{"enabled": true, "headline_size_max": 64, "headline_size_min": 44, "max_lines": 4, "kicker": true}'::jsonb,
  headline_composition_block TEXT   NOT NULL DEFAULT '',
  notes                 TEXT,
  updated_by            UUID        REFERENCES team_members(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER brand_visual_updated_at
  BEFORE UPDATE ON brand_visual
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Embeddable exemplar library. social_account_id NULL = company canon. Embedded
-- on save via text-embedding-3-small (HNSW index, pgvector 0.8.0).
CREATE TABLE voice_snippets (
  id                     UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  social_account_id      UUID        REFERENCES social_accounts(id) ON DELETE CASCADE,  -- NULL = company canon
  snippet_type           TEXT        NOT NULL
                           CHECK (snippet_type IN (
                             'phrase', 'opener', 'closer', 'transition',
                             'paragraph', 'full_post', 'cta')),
  body                   TEXT        NOT NULL,
  curator_note           TEXT,
  platform               TEXT        CHECK (platform IN ('linkedin', 'twitter_x')),  -- NULL = platform-agnostic
  topic_tags             TEXT[]      NOT NULL DEFAULT '{}',
  embedding              VECTOR(1536),
  is_starred             BOOLEAN     NOT NULL DEFAULT FALSE,
  source                 TEXT        NOT NULL DEFAULT 'manual'
                           CHECK (source IN ('manual', 'promoted_from_post', 'agent')),
  source_content_item_id UUID        REFERENCES content_items(id) ON DELETE SET NULL,
  created_by             UUID        REFERENCES team_members(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER voice_snippets_updated_at
  BEFORE UPDATE ON voice_snippets
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_voice_snippets_account   ON voice_snippets(social_account_id);
CREATE INDEX idx_voice_snippets_type      ON voice_snippets(snippet_type);
CREATE INDEX idx_voice_snippets_tags      ON voice_snippets USING GIN (topic_tags);
CREATE INDEX idx_voice_snippets_starred   ON voice_snippets(is_starred) WHERE is_starred;
CREATE INDEX idx_voice_snippets_embedding ON voice_snippets USING hnsw (embedding vector_cosine_ops);

-- Semantic retrieval for packages/voice (migrations 20260605130000,
-- 20260630010000). Top-N snippets by cosine similarity to a query embedding,
-- scoped account+umbrella (or umbrella-only when p_account_id is NULL),
-- platform-matched, starred-weighted. Account snippets take precedence: when the
-- account has any matching snippet of its own, the company-canon snippets are
-- ignored and the canon serves only as a fallback. Default PUBLIC execute, like
-- the other vector_search_* functions.
CREATE OR REPLACE FUNCTION match_voice_snippets(
  query_embedding  VECTOR(1536),
  p_account_id     UUID    DEFAULT NULL,
  p_platform       TEXT    DEFAULT NULL,
  match_count      INT     DEFAULT 5,
  star_boost       FLOAT   DEFAULT 0.05,
  match_threshold  FLOAT   DEFAULT 0.0,
  p_snippet_types  TEXT[]  DEFAULT NULL
)
RETURNS TABLE (
  id                UUID,
  social_account_id UUID,
  snippet_type      TEXT,
  body              TEXT,
  curator_note      TEXT,
  platform          TEXT,
  topic_tags        TEXT[],
  is_starred        BOOLEAN,
  similarity        FLOAT,
  score             FLOAT
)
LANGUAGE sql STABLE AS $$
  WITH candidates AS (
    SELECT
      vs.id, vs.social_account_id, vs.snippet_type, vs.body, vs.curator_note,
      vs.platform, vs.topic_tags, vs.is_starred,
      1 - (vs.embedding <=> query_embedding) AS similarity,
      (1 - (vs.embedding <=> query_embedding))
        + (CASE WHEN vs.is_starred THEN star_boost ELSE 0 END) AS score
    FROM voice_snippets vs
    WHERE vs.embedding IS NOT NULL
      AND (
        (p_account_id IS NOT NULL
          AND (vs.social_account_id = p_account_id OR vs.social_account_id IS NULL))
        OR (p_account_id IS NULL AND vs.social_account_id IS NULL)
      )
      AND (p_platform IS NULL OR vs.platform = p_platform OR vs.platform IS NULL)
      AND (p_snippet_types IS NULL OR vs.snippet_type = ANY(p_snippet_types))
      AND 1 - (vs.embedding <=> query_embedding) >= match_threshold
  )
  SELECT
    c.id, c.social_account_id, c.snippet_type, c.body, c.curator_note,
    c.platform, c.topic_tags, c.is_starred, c.similarity, c.score
  FROM candidates c
  WHERE
    -- Account snippets win: if the account has any of its own, drop canon.
    NOT EXISTS (SELECT 1 FROM candidates a WHERE a.social_account_id = p_account_id)
    OR c.social_account_id = p_account_id
  ORDER BY score DESC
  LIMIT match_count;
$$;


-- ============================================================
-- KNOWLEDGE BASE (Archivist)
-- ============================================================

CREATE TABLE knowledge_items (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title             TEXT NOT NULL,
  source_url        TEXT,
  source_type       TEXT NOT NULL
                    CHECK (source_type IN ('article', 'youtube', 'report', 'podcast', 'tweet', 'internal', 'other')),
  source_author     TEXT,
  source_date       DATE,
  raw_content       TEXT,
  summary           TEXT,
  key_arguments     JSONB DEFAULT '[]',
  topic_tags        TEXT[],
  stance            TEXT CHECK (stance IN ('aligned', 'neutral', 'opposed', 'mixed')),
  stance_reasoning  TEXT,
  bitcoin_relevance TEXT CHECK (bitcoin_relevance IN ('direct', 'indirect', 'tangential')),
  embedding         VECTOR(1536),
  fts               TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', COALESCE(raw_content, ''))) STORED,
  archived_by       UUID REFERENCES team_members(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER knowledge_items_updated_at
  BEFORE UPDATE ON knowledge_items
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_knowledge_items_embedding ON knowledge_items USING hnsw (embedding vector_cosine_ops);
CREATE INDEX idx_knowledge_items_fts ON knowledge_items USING gin(fts);
CREATE INDEX idx_knowledge_items_stance ON knowledge_items(stance);
CREATE INDEX idx_knowledge_items_source_type ON knowledge_items(source_type);
CREATE INDEX idx_knowledge_items_topic_tags ON knowledge_items USING gin(topic_tags);


-- Graph edges — adjacency list for recursive CTE traversal
-- Future-compatible with pgRouting (source/target/cost) and SQL/PGQ (VERTEX/EDGE)
CREATE TABLE knowledge_connections (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_item_id    UUID NOT NULL REFERENCES knowledge_items(id) ON DELETE CASCADE,
  target_item_id    UUID NOT NULL REFERENCES knowledge_items(id) ON DELETE CASCADE,
  relationship      TEXT NOT NULL
                    CHECK (relationship IN ('supports', 'contradicts', 'extends', 'updates', 'cites', 'related_to')),
  reasoning         TEXT,
  confidence        FLOAT CHECK (confidence >= 0 AND confidence <= 1),
  created_by_agent  TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_kc_source ON knowledge_connections(source_item_id);
CREATE INDEX idx_kc_target ON knowledge_connections(target_item_id);
CREATE INDEX idx_kc_relationship ON knowledge_connections(relationship);


-- ============================================================
-- FORMS
-- ============================================================

CREATE TABLE forms (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  slug          TEXT UNIQUE NOT NULL,
  description   TEXT,
  schema        JSONB NOT NULL DEFAULT '{}',
  is_published  BOOLEAN DEFAULT FALSE,
  created_by    UUID REFERENCES team_members(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER forms_updated_at
  BEFORE UPDATE ON forms
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


CREATE TABLE form_submissions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id       UUID NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  data          JSONB NOT NULL DEFAULT '{}',
  submitted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address    TEXT,
  contact_id    UUID REFERENCES contacts(id) ON DELETE SET NULL
);

CREATE INDEX idx_form_submissions_form ON form_submissions(form_id);
CREATE INDEX idx_form_submissions_submitted ON form_submissions(submitted_at DESC);


-- ============================================================
-- REQUIREMENTS (BA Agent)
-- ============================================================

CREATE TABLE requirements (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id            UUID REFERENCES projects(id) ON DELETE SET NULL,
  task_id               UUID REFERENCES tasks(id) ON DELETE SET NULL,
  title                 TEXT NOT NULL,
  description           TEXT,
  user_stories          JSONB DEFAULT '[]',
  acceptance_criteria   JSONB DEFAULT '[]',
  assumptions           TEXT[],
  constraints           TEXT[],
  out_of_scope          TEXT[],
  dependencies          JSONB DEFAULT '[]',
  status                TEXT NOT NULL DEFAULT 'draft'
                        CHECK (status IN ('draft', 'in_clarification', 'reviewed', 'approved', 'superseded')),
  clarification_rounds  JSONB DEFAULT '[]',
  created_by_agent      TEXT NOT NULL DEFAULT 'ba_agent',
  approved_by           UUID REFERENCES team_members(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER requirements_updated_at
  BEFORE UPDATE ON requirements
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_requirements_project ON requirements(project_id);
CREATE INDEX idx_requirements_status ON requirements(status);


-- ============================================================
-- RISK REGISTER (PM Agent)
-- ============================================================

CREATE TABLE risk_register (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      UUID REFERENCES projects(id) ON DELETE SET NULL,
  title           TEXT NOT NULL,
  description     TEXT,
  severity        TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  likelihood      TEXT NOT NULL CHECK (likelihood IN ('unlikely', 'possible', 'likely', 'certain')),
  status          TEXT NOT NULL DEFAULT 'identified'
                  CHECK (status IN ('identified', 'mitigating', 'accepted', 'resolved')),
  mitigation      TEXT,
  identified_by   TEXT NOT NULL,
  resolved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER risk_register_updated_at
  BEFORE UPDATE ON risk_register
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_risk_project ON risk_register(project_id);
CREATE INDEX idx_risk_status ON risk_register(status);


-- ============================================================
-- REMINDERS (Simon, Recorder)
-- ============================================================

CREATE TABLE reminders (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title              TEXT NOT NULL,
  description        TEXT,
  remind_at          TIMESTAMPTZ NOT NULL,
  assigned_to        UUID REFERENCES team_members(id),
  related_contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  related_task_id    UUID REFERENCES tasks(id) ON DELETE SET NULL,
  status             TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'fired', 'dismissed')),
  source             TEXT DEFAULT 'manual'
                     CHECK (source IN ('manual', 'coordinator_agent', 'recorder_agent')),
  created_by         UUID REFERENCES team_members(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_reminders_remind_at ON reminders(remind_at) WHERE status = 'pending';
CREATE INDEX idx_reminders_assigned ON reminders(assigned_to);


-- ============================================================
-- AGENT INFRASTRUCTURE
-- ============================================================

-- Conversation threads between Simon and directors
CREATE TABLE agent_conversations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signal_chat_id  TEXT NOT NULL,
  thread_type     TEXT NOT NULL CHECK (thread_type IN ('group', 'direct')),
  participant_ids UUID[],
  messages        JSONB DEFAULT '[]',
  -- Shape: [{ role: 'user'|'assistant', content: string, timestamp: string, sender_name?: string }]
  last_message_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_conversations_updated_at
  BEFORE UPDATE ON agent_conversations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_agent_conv_chat ON agent_conversations(signal_chat_id);

ALTER TABLE agent_conversations REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE agent_conversations;


-- Audit trail for all agent actions
CREATE TABLE agent_activity (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_name        TEXT NOT NULL
                    CHECK (agent_name IN ('simon', 'roger', 'archie', 'petra', 'bruno', 'charlie', 'rex', 'della', 'margot', 'lex')),
  action            TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'approved', 'rejected', 'auto', 'error')),

  trigger_type      TEXT CHECK (trigger_type IN ('call_transcript', 'signal_message', 'manual', 'scheduled', 'agent')),
  trigger_ref       TEXT,

  workflow_run_id   TEXT,
  parent_activity_id UUID REFERENCES agent_activity(id) ON DELETE SET NULL,

  -- Entity the action touched (for conflict detection)
  entity_type       TEXT,
  entity_id         TEXT,

  proposed_actions  JSONB DEFAULT '[]',
  approved_actions  JSONB DEFAULT '[]',

  approved_by       UUID REFERENCES team_members(id),
  approved_at       TIMESTAMPTZ,

  clarifications    JSONB DEFAULT '[]',
  -- Shape: [{ question, answer, resolved_at }]

  notes             TEXT,

  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_agent_activity_agent ON agent_activity(agent_name);
CREATE INDEX idx_agent_activity_status ON agent_activity(status);
CREATE INDEX idx_agent_activity_created ON agent_activity(created_at DESC);
CREATE INDEX idx_agent_activity_parent ON agent_activity(parent_activity_id);

CREATE TRIGGER agent_activity_updated_at
  BEFORE UPDATE ON agent_activity
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE agent_activity REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE agent_activity;


-- Registry of what the platform can do (Simon's capacity awareness)
CREATE TABLE platform_capabilities (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_name      TEXT NOT NULL
                  CHECK (agent_name IN ('simon', 'roger', 'archie', 'petra', 'bruno', 'charlie', 'rex', 'della', 'margot', 'lex')),
  capability      TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'planned', 'unavailable')),
  phase           TEXT,
  tools_required  TEXT[],
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER platform_capabilities_updated_at
  BEFORE UPDATE ON platform_capabilities
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_capabilities_agent ON platform_capabilities(agent_name);
CREATE INDEX idx_capabilities_status ON platform_capabilities(status);


-- Log of directives Simon couldn't fully fulfil
CREATE TABLE capacity_gaps (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  directive_summary   TEXT NOT NULL,
  gap_type            TEXT NOT NULL
                      CHECK (gap_type IN ('no_agent', 'missing_tool', 'workload', 'broken_chain')),
  details             TEXT,
  suggested_solution  TEXT,
  director_response   TEXT,
  resolved            BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_capacity_gaps_resolved ON capacity_gaps(resolved) WHERE resolved = FALSE;
CREATE INDEX idx_capacity_gaps_type ON capacity_gaps(gap_type);


-- ============================================================
-- ROUTINES (generic scheduled agent jobs)
-- ============================================================

CREATE TABLE routines (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT NOT NULL,
  description       TEXT,
  agent_name        TEXT NOT NULL
                    CHECK (agent_name IN
                      ('simon','roger','archie','petra','bruno','charlie','rex','della','margot','lex')),
  action_type       TEXT NOT NULL
                    CHECK (action_type IN ('research_digest','monitor_change',
                                           'news_ingest','news_source_scan','newsletter',
                                           'podcast_ingest','news_curation','indicator_poll',
                                           'onchain_poll')),
  action_config     JSONB NOT NULL DEFAULT '{}'::jsonb,
  frequency         TEXT NOT NULL
                    CHECK (frequency IN ('daily','weekly','fortnightly')),
  time_of_day       TIME NOT NULL DEFAULT '07:00',
  timezone          TEXT NOT NULL DEFAULT 'Australia/Melbourne',
  next_run_at       TIMESTAMPTZ NOT NULL,
  run_requested_at  TIMESTAMPTZ,  -- set by "Run now"; runs once even when inactive
  last_run_at       TIMESTAMPTZ,
  last_result       JSONB,
  last_status       TEXT CHECK (last_status IN ('success','failed','running')),
  last_error        TEXT,
  show_on_dashboard BOOLEAN NOT NULL DEFAULT FALSE,
  dashboard_title   TEXT,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_by        UUID REFERENCES team_members(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER routines_updated_at
  BEFORE UPDATE ON routines
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_routines_next_run  ON routines(next_run_at) WHERE is_active;
CREATE INDEX idx_routines_dashboard ON routines(show_on_dashboard) WHERE show_on_dashboard;


-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE team_members          ENABLE ROW LEVEL SECURITY;
ALTER TABLE companies             ENABLE ROW LEVEL SECURITY;
ALTER TABLE contacts              ENABLE ROW LEVEL SECURITY;
ALTER TABLE interactions          ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects              ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_items         ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_assets          ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_items       ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE forms                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE form_submissions      ENABLE ROW LEVEL SECURITY;
ALTER TABLE requirements          ENABLE ROW LEVEL SECURITY;
ALTER TABLE risk_register         ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders             ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_conversations   ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_activity        ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE capacity_gaps         ENABLE ROW LEVEL SECURITY;
ALTER TABLE routines              ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_accounts       ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_voice           ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_snippets        ENABLE ROW LEVEL SECURITY;

-- Authenticated team members can read and write everything
CREATE POLICY "team_members_all" ON team_members
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "companies_all" ON companies
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "contacts_all" ON contacts
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "interactions_all" ON interactions
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "projects_all" ON projects
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "tasks_all" ON tasks
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "content_items_all" ON content_items
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "brand_assets_all" ON brand_assets
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "knowledge_items_all" ON knowledge_items
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "knowledge_connections_all" ON knowledge_connections
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "forms_all" ON forms
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "form_submissions_read" ON form_submissions
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "form_submissions_insert" ON form_submissions
  FOR INSERT WITH CHECK (TRUE);

CREATE POLICY "requirements_all" ON requirements
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "risk_register_all" ON risk_register
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "reminders_all" ON reminders
  FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "agent_conversations_all" ON agent_conversations
  FOR ALL USING (auth.role() IN ('authenticated', 'service_role'));

CREATE POLICY "agent_activity_all" ON agent_activity
  FOR ALL USING (auth.role() IN ('authenticated', 'service_role'));

CREATE POLICY "platform_capabilities_all" ON platform_capabilities
  FOR ALL USING (auth.role() IN ('authenticated', 'service_role'));

CREATE POLICY "capacity_gaps_all" ON capacity_gaps
  FOR ALL USING (auth.role() IN ('authenticated', 'service_role'));

CREATE POLICY "routines_all" ON routines
  FOR ALL USING (auth.role() IN ('authenticated', 'service_role'));

CREATE POLICY "social_accounts_all" ON social_accounts
  FOR ALL USING (auth.role() IN ('authenticated', 'service_role'))
  WITH CHECK (auth.role() IN ('authenticated', 'service_role'));

CREATE POLICY "brand_voice_all" ON brand_voice
  FOR ALL USING (auth.role() IN ('authenticated', 'service_role'))
  WITH CHECK (auth.role() IN ('authenticated', 'service_role'));

CREATE POLICY "voice_snippets_all" ON voice_snippets
  FOR ALL USING (auth.role() IN ('authenticated', 'service_role'))
  WITH CHECK (auth.role() IN ('authenticated', 'service_role'));


-- ============================================================
-- VIEWS FOR AGENT CONTEXT QUERIES
-- ============================================================

CREATE VIEW v_open_tasks AS
  SELECT
    t.id,
    t.title,
    t.description,
    t.status,
    t.priority,
    t.due_date,
    t.reminder_at,
    t.source,
    t.parent_task_id,
    tm.full_name AS assigned_to_name,
    c.first_name || ' ' || c.last_name AS related_contact_name,
    p.name AS project_name
  FROM tasks t
  LEFT JOIN team_members tm ON tm.id = t.assigned_to
  LEFT JOIN contacts c ON c.id = t.related_contact_id
  LEFT JOIN projects p ON p.id = t.project_id
  WHERE t.status NOT IN ('done', 'cancelled');


CREATE VIEW v_recent_interactions AS
  SELECT
    i.id,
    i.type,
    i.direction,
    i.occurred_at,
    i.duration_seconds,
    i.participants,
    i.summary,
    i.extracted_data,
    i.source,
    c.first_name || ' ' || c.last_name AS contact_name,
    c.pipeline_stage,
    co.name AS company_name
  FROM interactions i
  LEFT JOIN contacts c ON c.id = i.contact_id
  LEFT JOIN companies co ON co.id = i.company_id
  ORDER BY i.occurred_at DESC;


CREATE VIEW v_contacts_overview AS
  SELECT
    c.id,
    c.first_name || ' ' || c.last_name AS full_name,
    c.job_title,
    c.pipeline_stage,
    c.bitcoin_literacy,
    c.tags,
    co.name AS company_name,
    co.industry,
    tm.full_name AS owner_name,
    COUNT(t.id) FILTER (WHERE t.status NOT IN ('done', 'cancelled')) AS open_tasks
  FROM contacts c
  LEFT JOIN companies co ON co.id = c.company_id
  LEFT JOIN team_members tm ON tm.id = c.owner_id
  LEFT JOIN tasks t ON t.related_contact_id = c.id
  GROUP BY c.id, co.name, co.industry, tm.full_name;


-- Unresolved capacity gaps for Simon's morning briefing
CREATE VIEW v_unresolved_capacity_gaps AS
  SELECT
    id,
    directive_summary,
    gap_type,
    details,
    suggested_solution,
    created_at
  FROM capacity_gaps
  WHERE resolved = FALSE
  ORDER BY created_at DESC;


-- Active platform capabilities for Simon's capacity check
CREATE VIEW v_active_capabilities AS
  SELECT
    agent_name,
    capability,
    status,
    phase,
    tools_required
  FROM platform_capabilities
  WHERE status = 'active'
  ORDER BY agent_name, capability;


-- ============================================================
-- SEED: RESEARCHER CAPABILITIES
-- ============================================================

INSERT INTO platform_capabilities (agent_name, capability, status, phase, tools_required, notes) VALUES
  ('rex', 'web_search',             'active', 'phase_1', ARRAY['search_web'],                   'Tavily Search API — 1,000 searches/month free tier'),
  ('rex', 'fact_verification',       'active', 'phase_1', ARRAY['search_web', 'fetch_url'],      'Cross-reference claims across multiple sources'),
  ('rex', 'url_ingestion',           'active', 'phase_1', ARRAY['fetch_url', 'crawl_structured'], 'Extract clean markdown from URLs for Archivist'),
  ('rex', 'content_summarisation',   'active', 'phase_1', ARRAY['search_web', 'fetch_url'],      'Structured summaries with key points and sources'),
  ('rex', 'topic_monitoring',        'active', 'phase_1', ARRAY['search_web'],                   'Scheduled monitoring via routines table (action_type=monitor_change)'),
  ('rex', 'scheduled_digests',       'active', 'phase_1', ARRAY['search_web', 'fetch_url'],      'Recurring research digests via routines table (action_type=research_digest)')
ON CONFLICT DO NOTHING;


-- ============================================================
-- FASTMAIL JMAP EMAIL AUTO-LOGGING
-- ============================================================

CREATE TABLE IF NOT EXISTS fastmail_accounts (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  username              TEXT        NOT NULL UNIQUE,
  token                 TEXT        NOT NULL,
  display_name          TEXT,
  is_active             BOOLEAN     NOT NULL DEFAULT true,
  watched_addresses     TEXT[]      NOT NULL DEFAULT '{}', -- empty = all; non-empty = filter by these aliases
  research_folder       TEXT,                              -- Fastmail folder of research newsletters; polled by researchMailListener (not CRM)
  last_error            TEXT,
  last_error_at         TIMESTAMPTZ,
  consecutive_failures  INTEGER     NOT NULL DEFAULT 0,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE TRIGGER fastmail_accounts_updated_at
  BEFORE UPDATE ON fastmail_accounts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE fastmail_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "fastmail_accounts_all" ON fastmail_accounts;
CREATE POLICY "fastmail_accounts_all" ON fastmail_accounts
  FOR ALL
  USING  (auth.role() IN ('authenticated', 'service_role'))
  WITH CHECK (auth.role() IN ('authenticated', 'service_role'));


CREATE TABLE IF NOT EXISTS fastmail_exclusions (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  type       TEXT        NOT NULL CHECK (type IN ('domain', 'email')),
  value      TEXT        NOT NULL UNIQUE,
  notes      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE fastmail_exclusions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "fastmail_exclusions_all" ON fastmail_exclusions;
CREATE POLICY "fastmail_exclusions_all" ON fastmail_exclusions
  FOR ALL
  USING  (auth.role() IN ('authenticated', 'service_role'))
  WITH CHECK (auth.role() IN ('authenticated', 'service_role'));


CREATE TABLE IF NOT EXISTS fastmail_sync_state (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        UUID        NOT NULL UNIQUE
                    REFERENCES fastmail_accounts(id) ON DELETE CASCADE,
  jmap_account_id   TEXT,
  inbox_query_state TEXT,
  sent_query_state  TEXT,
  research_query_state TEXT,                                -- JMAP incremental marker for the research folder
  last_synced_at    TIMESTAMPTZ,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE TRIGGER fastmail_sync_state_updated_at
  BEFORE UPDATE ON fastmail_sync_state
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE fastmail_sync_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "fastmail_sync_state_all" ON fastmail_sync_state;
CREATE POLICY "fastmail_sync_state_all" ON fastmail_sync_state
  FOR ALL
  USING  (auth.role() IN ('authenticated', 'service_role'))
  WITH CHECK (auth.role() IN ('authenticated', 'service_role'));


-- ============================================================
-- DISCOVERY INTERVIEWS
-- ============================================================

CREATE TABLE IF NOT EXISTS discovery_interviews (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id      UUID        REFERENCES contacts(id)  ON DELETE CASCADE,
  company_id      UUID        REFERENCES companies(id) ON DELETE SET NULL,
  interview_date  TIMESTAMPTZ,
  status          TEXT        NOT NULL DEFAULT 'scheduled'
                              CHECK (status IN ('scheduled','completed','cancelled','no_show')),
  channel         TEXT,
  notes           TEXT,
  pain_points     TEXT[]      DEFAULT '{}',
  trigger_event   trigger_event_type,
  email_thread_id TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER discovery_interviews_updated_at
  BEFORE UPDATE ON discovery_interviews
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX IF NOT EXISTS idx_di_contact ON discovery_interviews(contact_id);
CREATE INDEX IF NOT EXISTS idx_di_company ON discovery_interviews(company_id);
CREATE INDEX IF NOT EXISTS idx_di_date    ON discovery_interviews(interview_date DESC);

ALTER TABLE discovery_interviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "discovery_interviews_all" ON discovery_interviews;
CREATE POLICY "discovery_interviews_all" ON discovery_interviews
  FOR ALL USING (auth.role() = 'authenticated');


-- ============================================================
-- PAIN POINT LOG
-- ============================================================

CREATE TABLE IF NOT EXISTS pain_point_log (
  id            BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  interview_id  UUID        REFERENCES discovery_interviews(id) ON DELETE CASCADE,
  pain_point    TEXT        NOT NULL,
  change_type   TEXT        NOT NULL,
  changed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ppl_interview ON pain_point_log(interview_id);

CREATE OR REPLACE FUNCTION log_pain_points() RETURNS TRIGGER AS $$
DECLARE
  pp TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.pain_points IS NOT NULL THEN
      FOREACH pp IN ARRAY NEW.pain_points LOOP
        INSERT INTO pain_point_log(interview_id, pain_point, change_type, changed_at)
        VALUES (NEW.id, pp, 'insert', NOW());
      END LOOP;
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.pain_points IS DISTINCT FROM OLD.pain_points THEN
    IF NEW.pain_points IS NOT NULL THEN
      FOREACH pp IN ARRAY NEW.pain_points LOOP
        INSERT INTO pain_point_log(interview_id, pain_point, change_type, changed_at)
        VALUES (NEW.id, pp, 'update', NOW());
      END LOOP;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER pain_points_audit
  AFTER INSERT OR UPDATE ON discovery_interviews
  FOR EACH ROW EXECUTE FUNCTION log_pain_points();

ALTER TABLE pain_point_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pain_point_log_all" ON pain_point_log;
CREATE POLICY "pain_point_log_all" ON pain_point_log
  FOR ALL USING (auth.role() = 'authenticated');


-- ============================================================
-- SEGMENT SCORECARDS
-- ============================================================

CREATE TABLE IF NOT EXISTS segment_scorecards (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  segment_name        TEXT        UNIQUE NOT NULL,
  need_score          INTEGER     CHECK (need_score BETWEEN 1 AND 5),
  access_score        INTEGER     CHECK (access_score BETWEEN 1 AND 5),
  planned_interviews  INTEGER     NOT NULL DEFAULT 0,
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER segment_scorecards_updated_at
  BEFORE UPDATE ON segment_scorecards
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE segment_scorecards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "segment_scorecards_all" ON segment_scorecards;
CREATE POLICY "segment_scorecards_all" ON segment_scorecards
  FOR ALL USING (auth.role() = 'authenticated');


-- ============================================================
-- PHASE 2 — PROFESSIONAL PRESENCE & TESTING
-- ============================================================


-- ============================================================
-- PAIN POINTS (normalised from discovery_interviews.pain_points[])
-- ============================================================

CREATE TABLE IF NOT EXISTS pain_points (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  interview_id  UUID        NOT NULL REFERENCES discovery_interviews(id) ON DELETE CASCADE,
  content       TEXT        NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pp_interview ON pain_points(interview_id);

ALTER TABLE pain_points ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pain_points_all" ON pain_points;
CREATE POLICY "pain_points_all" ON pain_points
  FOR ALL USING (auth.role() = 'authenticated');


-- ============================================================
-- CORPORATE LEXICON
-- ============================================================

CREATE TABLE IF NOT EXISTS corporate_lexicon (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  term              TEXT        NOT NULL,
  professional_term TEXT        NOT NULL,
  definition        TEXT,
  category          TEXT,
  example_usage     TEXT,
  status            TEXT        NOT NULL DEFAULT 'draft'
                                CHECK (status IN ('draft', 'approved', 'deprecated')),
  version           INTEGER     NOT NULL DEFAULT 1,
  created_by        UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  approved_by       UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER corporate_lexicon_updated_at
  BEFORE UPDATE ON corporate_lexicon
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX IF NOT EXISTS idx_lexicon_status   ON corporate_lexicon(status);
CREATE INDEX IF NOT EXISTS idx_lexicon_category ON corporate_lexicon(category);
CREATE INDEX IF NOT EXISTS idx_lexicon_fts
  ON corporate_lexicon USING gin(to_tsvector('english', coalesce(term,'') || ' ' || coalesce(professional_term,'')));

ALTER TABLE corporate_lexicon ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "corporate_lexicon_all" ON corporate_lexicon;
CREATE POLICY "corporate_lexicon_all" ON corporate_lexicon
  FOR ALL USING (auth.role() = 'authenticated');


-- ============================================================
-- MVP TEMPLATES
-- ============================================================

CREATE TABLE IF NOT EXISTS mvp_templates (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  type        TEXT        NOT NULL CHECK (type IN ('one_pager', 'briefing_deck')),
  title       TEXT        NOT NULL,
  description TEXT,
  tags        TEXT[]      DEFAULT '{}',
  created_by  UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER mvp_templates_updated_at
  BEFORE UPDATE ON mvp_templates
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX IF NOT EXISTS idx_mvp_templates_type ON mvp_templates(type);

ALTER TABLE mvp_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mvp_templates_all" ON mvp_templates;
CREATE POLICY "mvp_templates_all" ON mvp_templates
  FOR ALL USING (auth.role() = 'authenticated');


CREATE TABLE IF NOT EXISTS mvp_template_versions (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id     UUID        NOT NULL REFERENCES mvp_templates(id) ON DELETE CASCADE,
  version_number  INTEGER     NOT NULL,
  status          TEXT        NOT NULL DEFAULT 'draft'
                              CHECK (status IN ('draft', 'approved', 'deprecated')),
  content         JSONB       NOT NULL DEFAULT '{}',
  created_by      UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  approved_by     UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (template_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_mvp_tv_template ON mvp_template_versions(template_id);
CREATE INDEX IF NOT EXISTS idx_mvp_tv_status   ON mvp_template_versions(template_id, status);

ALTER TABLE mvp_template_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mvp_template_versions_all" ON mvp_template_versions;
CREATE POLICY "mvp_template_versions_all" ON mvp_template_versions
  FOR ALL USING (auth.role() = 'authenticated');


-- ============================================================
-- FEEDBACK REPOSITORY
-- ============================================================

CREATE TABLE IF NOT EXISTS feedback (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id    UUID        REFERENCES contacts(id)    ON DELETE SET NULL,
  company_id    UUID        REFERENCES companies(id)   ON DELETE SET NULL,
  pain_point_id UUID        REFERENCES pain_points(id) ON DELETE SET NULL,
  source        TEXT        NOT NULL DEFAULT 'interview'
                            CHECK (source IN ('interview', 'survey', 'email', 'testimonial')),
  date_received DATE,
  category      TEXT        NOT NULL DEFAULT 'feature_request'
                            CHECK (category IN ('bug_report', 'feature_request', 'usability', 'testimonial')),
  rating        INTEGER     CHECK (rating BETWEEN 1 AND 5),
  description   TEXT        NOT NULL,
  tags          TEXT[]      DEFAULT '{}',
  sentiment     JSONB,
  created_by    UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  deleted_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER feedback_updated_at
  BEFORE UPDATE ON feedback
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX IF NOT EXISTS idx_feedback_contact    ON feedback(contact_id);
CREATE INDEX IF NOT EXISTS idx_feedback_company    ON feedback(company_id);
CREATE INDEX IF NOT EXISTS idx_feedback_pain_point ON feedback(pain_point_id);
CREATE INDEX IF NOT EXISTS idx_feedback_date       ON feedback(date_received DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_tags       ON feedback USING gin(tags);
CREATE INDEX IF NOT EXISTS idx_feedback_active     ON feedback(created_at DESC) WHERE deleted_at IS NULL;

ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "feedback_all" ON feedback;
CREATE POLICY "feedback_all" ON feedback
  FOR ALL USING (auth.role() = 'authenticated');


-- ============================================================
-- CONTENT_ITEMS — Insight Pipeline columns
-- ============================================================
-- Augments the existing table so LinkedIn content ideas can
-- reference a specific pain point, carry a priority score,
-- and store research links. Kanban view filters type='linkedin'.

ALTER TABLE content_items
  ADD COLUMN IF NOT EXISTS pain_point_id   UUID  REFERENCES pain_points(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS score           INTEGER,
  ADD COLUMN IF NOT EXISTS research_links  JSONB NOT NULL DEFAULT '[]';

-- ============================================================
-- SLIDE BUILDER (migration: 20260422000000_add_slide_builder)
-- ============================================================

CREATE TABLE assets (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       TEXT NOT NULL,
  uploaded_by  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  bucket       TEXT NOT NULL,
  path         TEXT NOT NULL,
  filename     TEXT NOT NULL,
  mime_type    TEXT NOT NULL,
  byte_size    BIGINT,
  width        INT,
  height       INT,
  alt_text     TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE decks (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  org_id       TEXT NOT NULL,
  title        TEXT NOT NULL,
  theme_id     TEXT NOT NULL DEFAULT 'company-default',
  status       TEXT NOT NULL DEFAULT 'draft'
               CHECK (status IN ('draft', 'published', 'archived')),
  aspect_ratio TEXT NOT NULL DEFAULT '16:9',
  created_by   UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by   UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE deck_slides (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id      UUID NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  type         TEXT NOT NULL
               CHECK (type IN ('title','section','agenda','two_column','image_caption','kpi_grid','quote','closing')),
  order_index  INT NOT NULL,
  content_json JSONB NOT NULL DEFAULT '{}',
  notes        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_pain_point ON content_items(pain_point_id);

-- ============================================================
-- COMPANY RECORDS (migration: 20260424000000_add_company_records)
-- ============================================================

CREATE TABLE company_record_types (
  key           TEXT        PRIMARY KEY,
  label         TEXT        NOT NULL,
  content_type  TEXT        NOT NULL CHECK (content_type IN ('text', 'markdown', 'image', 'file')),
  category      TEXT        NOT NULL,
  is_singleton  BOOLEAN     NOT NULL DEFAULT false,
  is_builtin    BOOLEAN     NOT NULL DEFAULT false,
  sort_order    INT         NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE company_records (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  type_key      TEXT        NOT NULL REFERENCES company_record_types(key) ON DELETE RESTRICT,
  value         TEXT,
  storage_path  TEXT,
  filename      TEXT,
  mime_type     TEXT,
  is_pinned     BOOLEAN     NOT NULL DEFAULT false,
  display_order INT         NOT NULL DEFAULT 0,
  created_by    UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- COMPANY DOMAINS (migration: 20260425000000_add_company_domains_and_subscriptions)
-- ============================================================

CREATE TABLE company_domains (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT        NOT NULL,
  provider     TEXT,
  renewal_date DATE,
  notes        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- COMPANY SUBSCRIPTIONS (migration: 20260425000000_add_company_domains_and_subscriptions)
-- ============================================================

CREATE TABLE company_subscriptions (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  business      TEXT        NOT NULL,
  website       TEXT,
  service_type  TEXT,
  payment_type  TEXT        CHECK (payment_type IN ('free', 'paid', 'trial')),
  expiry        DATE,
  account_email TEXT,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- PERSONAS (migration: 20260426000000_add_personas)
-- ============================================================
-- Ideal client archetypes for Della's inference and Content Creator context.
-- No foreign key to contacts — Della infers at query time.

CREATE TYPE persona_market_segment AS ENUM (
  'sme', 'public_company', 'family_office', 'hnw', 'startup', 'superannuation'
);

CREATE TYPE persona_sophistication_level AS ENUM (
  'novice', 'intermediate', 'expert'
);

CREATE TYPE persona_decision_style AS ENUM (
  'data_driven', 'consensus_seeking', 'risk_averse', 'opportunistic', 'process_oriented'
);

CREATE TABLE personas (
  id                     UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  name                   TEXT         NOT NULL UNIQUE,
  market_segment         persona_market_segment NOT NULL,
  sophistication_level   persona_sophistication_level NOT NULL DEFAULT 'intermediate',
  estimated_aum          TEXT,
  -- { north_star, anti_goal, decision_making_style, time_horizon, risk_tolerance, custom_traits[] }
  psychographic_profile  JSONB        DEFAULT '{}',
  -- { regulatory_hurdles[], gatekeepers[], preferred_mediums[], approval_layers, budget_approval_cycle }
  strategic_constraints  JSONB        DEFAULT '{}',
  -- { resonant_phrases[], success_indicators[], pain_point_keywords[] }
  success_signals        JSONB        DEFAULT '{}',
  objection_bank         TEXT[]       NOT NULL DEFAULT '{}',
  notes                  TEXT,
  created_by             UUID         REFERENCES team_members(id) ON DELETE SET NULL,
  created_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ============================================================
-- NEWS ITEMS (migration: 20260426120000_add_news_items)
-- ============================================================
-- Dedicated news aggregation store. Separate from knowledge_items because news
-- is high-volume, ephemeral, and freshness-centric. Promotable to knowledge_items.
-- routines.action_type constraint extended to include 'news_ingest'.

CREATE TYPE news_category AS ENUM (
  'regulatory',    -- ASIC, ATO, APRA, government policy
  'corporate',     -- ASX companies, treasury announcements
  'macro',         -- RBA rates, AUD, inflation, economic indicators
  'international'  -- US/EU/global regulation with AU implications
);

-- One row per upstream source feeding news_items. source_type discriminates the
-- ingestion path: rss/podcast read feed_url, youtube reads youtube_channel_url,
-- email receives newsletters at inbound_address (research+{slug}@<domain>) filed
-- into a Fastmail folder polled by researchMailListener.
-- (migrations: 20260525000000 base, 20260606120000 podcast/youtube,
--  20260617000000 email + Rex rubric curation fields)
CREATE TABLE news_sources (
  id                        UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name                      TEXT        NOT NULL,
  site_url                  TEXT,
  feed_url                  TEXT,                              -- rss/podcast only; UNIQUE where present
  source_type               TEXT        NOT NULL DEFAULT 'rss'
                              CHECK (source_type IN ('rss','podcast','youtube','email')),
  -- podcast / youtube config
  youtube_channel_url       TEXT,
  image_url                 TEXT,                              -- show artwork; set by podcast_ingest from channel-level feed art
  transcribe_with_deepgram  BOOLEAN     NOT NULL DEFAULT false,
  preferred_transcript_lang TEXT        NOT NULL DEFAULT 'en',
  max_backfill_episodes     INT         NOT NULL DEFAULT 25,
  max_episode_age_days      INT,
  -- email config
  slug                      TEXT,                              -- plus-address suffix + URL slug; UNIQUE where present
  inbound_address           TEXT,                              -- research+{slug}@<domain>
  sender_allowlist          TEXT[]      NOT NULL DEFAULT '{}', -- approved From addresses/domains
  -- shared curation (Rex rubric)
  tier                      TEXT        CHECK (tier IS NULL OR tier IN ('tier_1','tier_2','tier_3')),
  relevance_threshold       NUMERIC(3,2) NOT NULL DEFAULT 0.70,
  follow_links              BOOLEAN     NOT NULL DEFAULT false, -- fetch links inside an item as their own news_items
  max_followed_links        INT         NOT NULL DEFAULT 5      -- per-item cap; CHECK 0..20
                              CHECK (max_followed_links >= 0 AND max_followed_links <= 20),
  -- per-source link-following rules, applied to each link's real URL (migration: 20261024000000)
  link_allow_patterns       TEXT[]      NOT NULL DEFAULT '{}',  -- host or host+path prefixes; non-empty = must match one
  link_deny_patterns        TEXT[]      NOT NULL DEFAULT '{}',  -- same syntax; after the global deny lists
  link_extract_config       JSONB       NOT NULL DEFAULT '{}',  -- Jina options: { targetSelector?, removeSelector? }
  multi_story               BOOLEAN     NOT NULL DEFAULT false, -- roundup newsletter: key points extracted per section (migration: 20261117200000)
  is_active                 BOOLEAN     NOT NULL DEFAULT true,
  last_scanned_at           TIMESTAMPTZ,
  last_status               TEXT        CHECK (last_status IN ('success','failed')),
  last_error                TEXT,
  created_by                UUID        REFERENCES team_members(id),
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT news_sources_feed_required CHECK (
       (source_type IN ('rss','podcast') AND feed_url IS NOT NULL)
    OR (source_type = 'youtube' AND youtube_channel_url IS NOT NULL)
    OR (source_type = 'email' AND inbound_address IS NOT NULL) )
);
-- UNIQUE (feed_url) WHERE feed_url IS NOT NULL; UNIQUE (slug) WHERE slug IS NOT NULL.

CREATE TABLE news_items (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title                TEXT NOT NULL,
  url                  TEXT NOT NULL UNIQUE,        -- synthesized from Message-ID for email items without a URL
  url_hash             TEXT GENERATED ALWAYS AS (md5(url)) STORED,
  source_id            UUID REFERENCES news_sources(id) ON DELETE SET NULL,  -- configured source (email always; rss/podcast going forward)
  source_name          TEXT NOT NULL DEFAULT '',
  ingestion_ref        TEXT,                        -- email Message-ID; idempotency key, deduped before url/semantic dedup
  canonical_url        TEXT,                        -- real "view in browser"/original link (email items)
  image_url            TEXT,                        -- og:image/twitter:image scraped from the source page (web-page ingestion paths only)
  paywalled            BOOLEAN,                     -- article sits behind a paywall; null = not checked (email bodies, pre-column rows, unfetchable pages)
  author               TEXT,
  published_at         TIMESTAMPTZ,
  fetched_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  body_markdown        TEXT,
  body_truncated       BOOLEAN NOT NULL DEFAULT false,  -- the HTML or Jina cap cut the body (migration: 20261024000000)
  summary              TEXT,
  key_points           JSONB NOT NULL DEFAULT '[]'::jsonb,
  category             news_category NOT NULL,
  topic_tags           TEXT[] NOT NULL DEFAULT '{}',
  australian_relevance BOOLEAN NOT NULL DEFAULT TRUE,
  relevance_score      NUMERIC(3,2),
  relevance_reasoning  TEXT,                        -- Rex rubric: candid internal justification
  curator_notes        TEXT,                        -- pre-filled with Rex's suggestion, human-editable
  rex_metadata         JSONB NOT NULL DEFAULT '{}'::jsonb,  -- dimension scores, flags, rubric_version
  has_pdf_attachment   BOOLEAN NOT NULL DEFAULT FALSE,
  attachment_count     INT NOT NULL DEFAULT 0,
  embedding            VECTOR(1536),
  fts                  TSVECTOR GENERATED ALWAYS AS (
                         to_tsvector('english',
                           coalesce(title, '') || ' ' || coalesce(summary, ''))
                       ) STORED,
  status               TEXT NOT NULL DEFAULT 'new'
                         CHECK (status IN ('new','reviewed','archived','promoted','extraction_failed')),
  knowledge_item_id    UUID REFERENCES knowledge_items(id) ON DELETE SET NULL,
  ingested_by          TEXT NOT NULL DEFAULT 'rex',
  routine_id           UUID REFERENCES routines(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One item per (source, Message-ID) for email idempotency; legacy NULL refs unaffected.
CREATE UNIQUE INDEX IF NOT EXISTS news_items_source_ingestion_ref_uniq
  ON news_items (source_id, ingestion_ref) WHERE ingestion_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS news_items_source_idx ON news_items (source_id);

-- Email body as received, for re-running extraction as the cleaner improves.
-- Carries subscriber tokens by nature: team-only, never a subscriber policy,
-- never a client read model. Email items only — followed links are refetchable.
-- (migration: 20261024000000; RLS: is_team_member())
CREATE TABLE news_item_raw (
  news_item_id      UUID PRIMARY KEY REFERENCES news_items(id) ON DELETE CASCADE,
  format            TEXT NOT NULL CHECK (format IN ('html', 'text')),
  raw               TEXT NOT NULL,                -- capped at 1 MB (matches JMAP maxBodyValueBytes)
  raw_chars         INT  NOT NULL,                -- length before the cap
  extractor_version TEXT NOT NULL,                -- cleaner that produced the current body_markdown
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Temporary: pre-backfill copy of every news_items row backfillNewsletterContent
-- changes. Holds the tokens the backfill removes — drop once verified.
-- (migration: 20261024000000; RLS: is_team_member())
CREATE TABLE news_items_backfill_snapshot (
  id              UUID PRIMARY KEY,
  url             TEXT NOT NULL,
  canonical_url   TEXT,
  ingestion_ref   TEXT,
  body_markdown   TEXT,
  relevance_score NUMERIC(3,2),
  status          TEXT,
  snapshot_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Publishers behind a hard or metered paywall, edited from /news/sources. A web
-- article whose host is one of these (or a subdomain) is ingested with
-- news_items.paywalled = true — the fallback for sites that block the page
-- fetch. (migration: 20261003120100; RLS: is_team_member())
CREATE TABLE paywalled_domains (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  domain      TEXT        NOT NULL UNIQUE,              -- bare lowercase host, no www.
  created_by  UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- PUBLISHERS (migration: 20261224060000_publishers; RLS: is_team_member(), no client policy)
-- Who wrote an item, kept apart from how it reached us (news_sources). The
-- vetting decision a Brief headline gates on. Seeded with one approved
-- publisher per distinct news_sources.name, plus observed article hosts.
--   publishers(id, name, status approved|ignored, ignore_reason aggregator|
--     personal_blog|social|paywalled_research|vendor_marketing|other (set iff
--     ignored), redistribution_default, notes, decided_by, decided_at, timestamps)
--   publisher_domains(host PK — bare lowercase, no www. — publisher_id)
--   news_sources.publisher_id, news_items.publisher_id → publishers
--   news_items.url_host TEXT GENERATED ALWAYS AS (url_host(coalesce(canonical_url, url))) STORED
--   url_host(url) — NULL for email:// and other synthetic URLs
--   publisher_for_host(host) — exact row, else one subdomain level up
--   news_item_publisher(source_id, url, canonical_url) — source's publisher for
--     feeds and issues; the linked page's for links followed out of a newsletter
--   trigger news_items_publisher (BEFORE INSERT OR UPDATE OF canonical_url):
--     stamps publisher_id and, when approved, renames source_name to it

-- BRIEF HEADLINES (migration: 20261224060100_brief_headlines)
-- Dated editions of the day's third-party headlines for Minute's Brief, copied
-- in by the briefHeadlines workflow after a vetted-publisher check and a Lex
-- title classification. Both editions (Board, Trustee) see the same headlines.
--   brief_headline_editions(id, edition_date DATE UNIQUE (Melbourne), status
--     pending|published|empty|withdrawn, window_start, window_end (as-at),
--     published_at, workflow_run_id, timestamps). Client read: published, empty.
--   brief_headlines(id, edition_id, news_item_id ON DELETE SET NULL, title,
--     source_name, source_url http(s), category regulatory|corporate|macro|
--     international, published_at, withdrawn_at, created_at; UNIQUE (edition_id,
--     news_item_id)). No rank column. Client read: not withdrawn, edition published.
--   brief_headline_reviews(team only): one row per candidate considered —
--     origin curated|top_up, editor_position (audit only), eligibility eligible|
--     podcast|email_issue|unresolved_link|bad_title|unvetted_publisher|
--     ignored_publisher|archived|no_category, compliance_class, compliance_notes,
--     verdict pending|neutral|withheld|reinstated|dropped, decided_by/at.
--   trigger brief_headlines_gate (BEFORE INSERT): refuses a headline whose item
--     has no approved publisher or no neutral/reinstated review in its edition.
--   v_publisher_queue (security_invoker): unattributed hosts with 2+ strong or
--     5+ items in 30 days, with sample ids and Brief drop counts.
--
-- CLIENT GATE STATE (migration: 20261229213000_client_gate_state)
-- Minute's access gate in one read, used by its middleware and page bundle.
--   client_gate_state() → (account_id, status, client_type, disclosure_current),
--     SECURITY INVOKER, so RLS applies as for direct reads of client_users,
--     client_accounts, client_disclosures and compliance_documents. One row for
--     the calling session's client_users row, none for anyone else (a team
--     member, a disabled seat). disclosure_current: an acknowledgement exists
--     for the active Service Statement's version; false when none is active.
--
-- BRIEF HEADLINES: RUN LEX AGAIN (migration: 20261230090000_brief_headline_rerun_requests)
-- A run with no model credit keeps only the editor's picks, unchecked, and waits.
--   brief_headline_rerun_requests(team only): id, edition_id CASCADE, status
--     pending|working|done|failed, error, requested_by, timestamps, completed_at.
--     One open request an edition. Realtime; briefHeadlinesRerunListener claims it.
--
-- PUBLISH A TEMPLATE VERSION (migration: 20261231013000_publish_template_version)
--   publish_template_version(p_id, p_notes, p_review_due) → void, SECURITY
--     INVOKER: records the Lex review on a draft template version, supersedes
--     the active version with the same slug, then activates this one, in one
--     transaction (idx_prepare_templates_one_active allows one active per slug).
--
-- CLIENT REPORTS (migration: 20261230120000_client_reports)
-- Reports in Minute: the Brief's Reports section, /reports and /reports/<slug>.
--   client_reports(id, report_id UNIQUE SET NULL, slug UNIQUE, title,
--     publisher_name, report_kind, published_on (publisher's date, when known),
--     source_url https (the publisher's page, never BTS's copy), file_format
--     pdf|html, page_count, summary, key_points[], status draft|lex_review|
--     published|archived, published_at (first publish), Lex review columns as
--     client_glossary_entries, lex_verdict and copy_flags (the draft step's
--     checks), timestamps). CHECK: published needs a named Lex review. Client
--     read: published. Both editions read the same.
--   trigger client_reports_gate (BEFORE INSERT OR UPDATE): a published row needs
--     a quotable report with no newer version; stamps published_at.
--   cover_path, cover_kind page|share, cover_source_url, cover_checked_at
--     (20261230150000_client_report_covers): page one of a PDF, or a web
--     page's share image, as `<id>.webp` in the private report-covers bucket;
--     a subscriber reads it only while the report is published.
--
-- CLIENT GLOSSARY (migration: 20261227120000_client_glossary)
-- The terms the Brief links to from the end of each section, at /glossary.
--   client_glossary_entries(id, slug UNIQUE, term, category indicators|bitcoin|
--     macro|treasury, summary, body (markdown), aliases[] (matched as whole
--     words in headlines and the Report), metric_keys[] (findings engine keys),
--     related_slugs[], status draft|lex_review|published|archived, Lex review
--     columns as client_library_entries, timestamps). CHECK: published needs a
--     named Lex review. Client read: published. Both editions read the same.
--   client_glossary_links(id, entry_id CASCADE, kind article|video|paper, title,
--     url https, source_name, length_note, status proposed|approved|withdrawn,
--     publisher_id, checked_at, approved_by/at, sort_order; UNIQUE (entry_id,
--     url)). CHECK: approved needs approver, time and check date. Client read:
--     approved, on a published entry.
--   trigger client_glossary_links_gate (BEFORE INSERT OR UPDATE): an approved
--     article must be on an approved publisher's host; stamps publisher_id.
--   brief_headline_glossary_slugs(edition_id) → (headline_id, slug), SECURITY
--     DEFINER (20261229120000): published glossary terms each live headline's
--     news_items.summary uses, matched in the database as the client matches
--     titles; returns slugs only, so the internal summary never reaches a
--     subscriber. Clients and team only.
--
-- CLIENT FEEDBACK (migration: 20261229150000_client_feedback)
-- Taps on fixed choices in Minute: a Brief section or the Brief rated, a problem
-- reported on Help and feedback, an idea picked. No text column.
--   client_feedback(id, client_user_id DEFAULT auth.uid(), account_id, kind
--     section|brief|problem|idea, topic, rating, reasons[], brief_id
--     (market_reports id, no FK), status new|looked_at|fixed|logged,
--     status_changed_at, created_at). CHECK client_feedback_shape: each kind's
--     topic, rating and reasons from its closed list (CLIENT_FEEDBACK in
--     @platform/data). Subscribers insert own rows as new and read none; team
--     all, read in HQ at /clients/feedback.
--
-- CLIENT LAW AND RULINGS (migration: 20261227200000_client_law)
-- Legislation, ATO rulings and court decisions at /law, each with its standing.
--   client_law_entries(id, slug UNIQUE, kind legislation|ruling|case, title,
--     citation, authority, dated_on, summary, body (markdown), still_open,
--     standing (CHECK fits the kind: legislation in_force|not_yet_in_force|
--     repealed; ruling or case current|under_appeal|overturned|withdrawn|
--     superseded), standing_note, standing_checked_at, standing_check_due,
--     compilation, in_force_from, history jsonb [{on, note}], client_type
--     corporate|smsf|both, aliases[], related_slugs[], status draft|lex_review|
--     published|archived, Lex review columns as client_library_entries,
--     created_by, timestamps). CHECK: published needs a named Lex review and a
--     standing check. Client read: published, for both or the reader's type.
--   client_law_source_hosts(host PK, name): official hosts a source may use.
--   client_law_sources(id, entry_id CASCADE, title, url https, source_name,
--     is_primary, host, sort_order; UNIQUE (entry_id, url)). Client read: on a
--     readable entry.
--   trigger client_law_sources_gate (BEFORE INSERT OR UPDATE): the url's host,
--     or a parent of it, must be listed; stamps host.
--   trigger client_law_entries_publish_gate: publishing needs a primary source.
--
-- CLIENT LIBRARY BRIEFS (migration: 20261228100000_client_library_briefs)
-- The Library drafting queue. A founder writes a brief on /compliance;
-- libraryBriefListener has Charlie draft it from its sources, runs the copy
-- check and Lex, and writes a lex_review entry. Nothing here publishes.
--   client_library_briefs(id, section_id CASCADE, title, scope, source_urls[]
--     (1 to 8, each https), status pending|drafting|drafted|failed, error,
--     entry_id SET NULL, requested_by, timestamps, completed_at). Team only.
--     In the supabase_realtime publication.
--   client_library_entries gains brief_id, lex_verdict jsonb, copy_flags jsonb
--     and draft_sources jsonb: what the reviewer sees beside a drafted entry.
--
-- BRIEF HEADLINE ACTIONS (migration: 20261224070000_brief_headline_actions;
-- SECURITY INVOKER, revoked from anon)
--   brief_headline_reviews.title: the cleaned title Lex judged
--   brief_headlines.paywalled: copied from news_items.paywalled at publish;
--     Minute marks these "Paywall" beside the publisher
--   publish_brief_headline_edition(edition_id) → (status, headlines): copies a
--     pending edition's neutral and reinstated reviews into brief_headlines;
--     status becomes published, or empty when none passed
--   reinstate_brief_headline(review_id): withheld → reinstated; on a live
--     edition it inserts the headline straight away (empty → published)
--   approve_publisher_host(host, name, redistribution),
--   map_host_to_publisher(host, publisher_id),
--   ignore_publisher_host(host, name, reason) → (publisher_id, attributed):
--     the /news/sources vetting actions; each refuses a host another publisher
--     holds (assert_host_unclaimed, 23505 "host_claimed: …") and backfills
--     the host's newest 25 items from the last 90 days
--   backfill_host_publisher(host, limit = 25) → attributed: one batch of the
--     host's unattributed items (publisher_id and source_name in one update),
--     newest first; HQ calls it again until a batch comes back short
--     (20261227090000). reinstate_brief_headline attributes its own item first
--   20261227100000 is data only: decodes HTML entities in stored titles and
--     takes a trailing " · Publisher" off Brief titles
--   publishers.status gains 'platform' (Facebook, X, LinkedIn, YouTube, Medium,
--     Substack...): never approved as a whole; each story is vetted on its own
--   brief_headline_reviews.site_host / site_suggestion (approve|ignore) /
--     site_name / site_reason: a curated story from a site nobody has vetted,
--     withheld for a founder with Lex's view of the site; story_vetted_by /
--     story_vetted_at when a founder keeps that one story without the site
--   keep_brief_story(review_id): keeps such a story; the gate accepts it
--   insert_brief_headline(review_id), brief_headline_source_name(item_id):
--     shared by publish, reinstate and keep
--   Seeds the platforms and a starter list of ~65 known quality sites
--     (central banks, regulators, research, wires, crypto outlets)
--   routines.action_config.brief_headlines on the news_curation routine:
--     {enabled, review_mode, min_items, max_items, vet_notify_ids}, seeded on, in
--     review mode, with the "sites to vet" email going to Chris

-- QUOTE OF THE DAY (migration: 20261227220000_brief_quote_of_the_day)
--   brief_quote_candidates(team only): every line Lex judged for an edition,
--     copied word for word from a published story's body_markdown. verdict
--     chosen | passed | withheld | set_aside | dropped; at most one chosen per
--     edition (uniq_brief_quote_candidates_chosen), and a chosen one names its
--     speaker (brief_quote_candidates_chosen_named)
--   brief_quotes(edition_id UNIQUE, headline_id → brief_headlines, candidate_id,
--     quote_text, speaker_name, speaker_role, withdrawn_at): the client-safe
--     snapshot. Trigger brief_quotes_gate refuses a row that is not the
--     edition's chosen candidate, word for word, on a live headline of the same
--     story. Clients read it while the edition is published and its headline live
--   insert_brief_quote(edition_id): called by publish_brief_headline_edition
--     after the headlines; drop_brief_quote(edition_id): marks the chosen line
--     dropped and withdraws a live quote
--   routines.action_config.brief_headlines.quote_of_the_day: on unless false

-- RPC: semantic search on news_items. plpgsql so the published_at window can use
-- its index under a generic plan (20261224090000_vector_search_news_fast.sql). An
-- undated item counts by fetched_at (20261225050000_vector_search_news_undated_window.sql).
CREATE OR REPLACE FUNCTION vector_search_news(
  query_embedding  VECTOR(1536),
  match_threshold  FLOAT   DEFAULT 0.7,
  match_count      INT     DEFAULT 20,
  filter_category  TEXT    DEFAULT NULL,
  filter_days      INT     DEFAULT 30
)
RETURNS TABLE (
  id           UUID,
  title        TEXT,
  summary      TEXT,
  category     news_category,
  published_at TIMESTAMPTZ,
  url          TEXT,
  similarity   FLOAT
)
LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_since TIMESTAMPTZ;
BEGIN
  IF filter_days IS NULL THEN
    -- No window: walk the HNSW index in distance order. The threshold is
    -- applied after the walk, so a high threshold can return fewer rows.
    RETURN QUERY
      SELECT n.id, n.title, n.summary, n.category, n.published_at, n.url, n.similarity
      FROM (
        SELECT ni.id, ni.title, ni.summary, ni.category, ni.published_at, ni.url,
               1 - (ni.embedding <=> query_embedding) AS similarity
        FROM news_items ni
        WHERE ni.embedding IS NOT NULL
          AND (filter_category IS NULL OR ni.category::TEXT = filter_category)
        ORDER BY ni.embedding <=> query_embedding
        LIMIT match_count
      ) n
      WHERE n.similarity > match_threshold
      ORDER BY n.similarity DESC;
    RETURN;
  END IF;

  -- A window: narrow by published_at first (btree index), then score only
  -- those rows exactly. Scoring every row timed out at 8s once the table
  -- passed ~20,000 rows.
  v_since := NOW() - make_interval(days => filter_days);
  RETURN QUERY
    WITH candidates AS MATERIALIZED (
      SELECT ni.id, ni.title, ni.summary, ni.category, ni.published_at, ni.url, ni.embedding
      FROM news_items ni
      WHERE ni.embedding IS NOT NULL
        AND (ni.published_at >= v_since OR (ni.published_at IS NULL AND ni.fetched_at >= v_since))
        AND (filter_category IS NULL OR ni.category::TEXT = filter_category)
    ),
    scored AS (
      SELECT c.id, c.title, c.summary, c.category, c.published_at, c.url,
             1 - (c.embedding <=> query_embedding) AS similarity
      FROM candidates c
    )
    SELECT s.id, s.title, s.summary, s.category, s.published_at, s.url, s.similarity
    FROM scored s
    WHERE s.similarity > match_threshold
    ORDER BY s.similarity DESC
    LIMIT match_count;
END;
$$;


-- ============================================================
-- PRODUCTS & SERVICES
-- ============================================================

CREATE TABLE IF NOT EXISTS products_services (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  name                 TEXT        NOT NULL,
  company_id           UUID        REFERENCES companies(id) ON DELETE SET NULL,
  business_name        TEXT,
  australian_owned     BOOLEAN     NOT NULL DEFAULT FALSE,
  category             TEXT        CHECK (category IN (
                         'custody', 'exchange', 'wallet_software', 'wallet_hardware',
                         'payment_processing', 'treasury_management', 'education',
                         'consulting', 'insurance', 'lending', 'other'
                       )),
  description          TEXT,
  logo_url             TEXT,
  product_image_url    TEXT,        -- retired: no longer read or written; uploaded images live in product_images
  featured_image_id    UUID,        -- FK (featured_image_id, id) → product_images(id, product_service_id), added below
  key_relationship_id  UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  created_by           UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Child: referral agreements
CREATE TABLE IF NOT EXISTS product_referral_agreements (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  product_service_id UUID        NOT NULL REFERENCES products_services(id) ON DELETE CASCADE,
  agreement_type     TEXT        CHECK (agreement_type IN (
                       'referral_fee', 'revenue_share', 'affiliate', 'strategic', 'other'
                     )),
  counterparty_name  TEXT,
  fee_structure      TEXT,
  percentage         NUMERIC(5,2),
  active             BOOLEAN     NOT NULL DEFAULT TRUE,
  notes              TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Child: uploaded images (bucket: product-images, private). focal_x/focal_y are
-- percentages fed to CSS object-position, so one file crops to square or wide.
CREATE TABLE IF NOT EXISTS product_images (
  id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  product_service_id UUID         NOT NULL REFERENCES products_services(id) ON DELETE CASCADE,
  storage_path       TEXT         NOT NULL UNIQUE,
  filename           TEXT,
  mime_type          TEXT,
  byte_size          BIGINT,
  width              INTEGER,
  height             INTEGER,
  alt_text           TEXT,
  focal_x            NUMERIC(5,2) NOT NULL DEFAULT 50 CHECK (focal_x BETWEEN 0 AND 100),
  focal_y            NUMERIC(5,2) NOT NULL DEFAULT 50 CHECK (focal_y BETWEEN 0 AND 100),
  sort_order         INTEGER      NOT NULL DEFAULT 0,
  created_by         UUID         REFERENCES team_members(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (id, product_service_id)
);

-- One featured image per product, and only one of its own.
ALTER TABLE products_services
  ADD CONSTRAINT products_services_featured_image_fkey
  FOREIGN KEY (featured_image_id, id)
  REFERENCES product_images(id, product_service_id)
  ON DELETE SET NULL (featured_image_id);

-- Junction: key contacts
CREATE TABLE IF NOT EXISTS product_key_contacts (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  product_service_id UUID        NOT NULL REFERENCES products_services(id) ON DELETE CASCADE,
  contact_id         UUID        NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  role               TEXT        CHECK (role IN ('primary', 'technical', 'sales', 'support', 'other')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_service_id, contact_id)
);


-- ============================================================
-- ADVISORS & PARTNERS
-- ============================================================

CREATE TABLE IF NOT EXISTS advisors_partners (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  name                TEXT        NOT NULL,
  type                TEXT        NOT NULL CHECK (type IN ('advisor', 'partner')),
  company_id          UUID        REFERENCES companies(id) ON DELETE SET NULL,
  specialization      TEXT,
  engagement_model    TEXT        CHECK (engagement_model IN (
                        'ongoing_retainer', 'project_based', 'ad_hoc',
                        'revenue_share', 'honorary'
                      )),
  rate_notes          TEXT,
  bio                 TEXT,
  logo_url            TEXT,
  website             TEXT,
  linkedin_url        TEXT,
  key_relationship_id UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  active              BOOLEAN     NOT NULL DEFAULT TRUE,
  created_by          UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Junction: key contacts
CREATE TABLE IF NOT EXISTS advisor_partner_contacts (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  advisor_partner_id  UUID        NOT NULL REFERENCES advisors_partners(id) ON DELETE CASCADE,
  contact_id          UUID        NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  role                TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (advisor_partner_id, contact_id)
);

-- ============================================================
-- PLATFORM FILES (migration: 20260427120000_add_platform_files)
-- General-purpose file library. Separate from slide-assets.
-- ============================================================

CREATE TABLE platform_files (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            TEXT        NOT NULL DEFAULT 'bts',
  name              TEXT        NOT NULL,           -- display name (renameable)
  original_filename TEXT        NOT NULL,           -- filename as uploaded
  bucket            TEXT        NOT NULL DEFAULT 'platform-files',
  storage_path      TEXT        NOT NULL,
  mime_type         TEXT        NOT NULL,
  byte_size         BIGINT,
  tags              TEXT[]      NOT NULL DEFAULT '{}',
  is_public         BOOLEAN     NOT NULL DEFAULT false,
  uploaded_by       UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_platform_files_org     ON platform_files(org_id);
CREATE INDEX idx_platform_files_created ON platform_files(created_at DESC);
CREATE INDEX idx_platform_files_tags    ON platform_files USING GIN(tags);

CREATE TRIGGER platform_files_updated_at
  BEFORE UPDATE ON platform_files
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE platform_files ENABLE ROW LEVEL SECURITY;

CREATE POLICY "platform_files_all" ON platform_files
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- ============================================================
-- PLATFORM FILES — STORAGE BUCKET + POLICIES
-- (migration: 20260428120000_fix_platform_files_storage_rls)
-- createSignedUploadUrl checks storage.objects INSERT policy
-- before issuing a token, so uploads require these policies.
-- ============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('platform-files', 'platform-files', false, 52428800, null)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "platform_files_objects_insert" ON storage.objects
  FOR INSERT TO authenticated, service_role
  WITH CHECK (bucket_id = 'platform-files');

CREATE POLICY "platform_files_objects_select" ON storage.objects
  FOR SELECT TO authenticated, service_role
  USING (bucket_id = 'platform-files');

CREATE POLICY "platform_files_objects_update" ON storage.objects
  FOR UPDATE TO authenticated, service_role
  USING (bucket_id = 'platform-files')
  WITH CHECK (bucket_id = 'platform-files');

CREATE POLICY "platform_files_objects_delete" ON storage.objects
  FOR DELETE TO authenticated, service_role
  USING (bucket_id = 'platform-files');

-- ============================================================
-- PLATFORM FILES — PUBLIC SHARE ACCESS
-- (migration: 20260621120000_platform_files_public_share)
-- The /share/<id> route resolves files for anon visitors, but
-- only while the file is public. Flipping back to private revokes.
-- ============================================================

CREATE POLICY "platform_files_public_select" ON platform_files
  FOR SELECT TO anon
  USING (is_public = true);

CREATE POLICY "platform_files_objects_public_select" ON storage.objects
  FOR SELECT TO anon
  USING (
    bucket_id = 'platform-files'
    AND EXISTS (
      SELECT 1 FROM platform_files pf
      WHERE pf.storage_path = storage.objects.name
        AND pf.is_public = true
    )
  );

-- ============================================================
-- DOCUMENTS — general-purpose document writing
-- (migration: 20260429000000_add_documents_table)
-- ============================================================

CREATE TABLE IF NOT EXISTS documents (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  type        text NOT NULL CHECK (type IN ('report','proposal','brief','memo','strategy')),
  title       text NOT NULL,
  description text,
  tags        text[] NOT NULL DEFAULT '{}',
  created_by  uuid REFERENCES auth.users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS document_versions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id    uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  status         text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','deprecated')),
  content        jsonb NOT NULL DEFAULT '{}',
  created_by     uuid REFERENCES auth.users(id),
  approved_by    uuid REFERENCES auth.users(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, version_number)
);

CREATE TRIGGER documents_updated_at
  BEFORE UPDATE ON documents
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE documents         ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Team members can manage documents"
  ON documents FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Team members can manage document versions"
  ON document_versions FOR ALL TO authenticated USING (true) WITH CHECK (true);


-- ============================================================
-- CONTENT EMBEDDINGS (migration: 20260531000000_add_content_embeddings)
-- ============================================================
-- RAG vector store for the newsletter workflow. Indexes content_items and
-- interactions; embeddings are (re)generated in the app layer by
-- contentEmbeddingListener, not a DB trigger. Search via the
-- vector_search_content RPC.

CREATE TABLE content_embeddings (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_table  TEXT NOT NULL CHECK (source_table IN ('content_items', 'interactions')),
  source_id     UUID NOT NULL,
  chunk_index   INT NOT NULL DEFAULT 0,
  chunk_text    TEXT NOT NULL,
  embedding     VECTOR(1536),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Indexes: content_embeddings_source_idx (source_table, source_id),
--          content_embeddings_embedding_idx HNSW (embedding vector_cosine_ops)
-- RPC: vector_search_content(query_embedding, match_threshold, match_count, filter_days, filter_source)


-- ============================================================
-- NEWSLETTER RUNS (migration: 20260531000001_add_newsletter_runs)
-- ============================================================
-- One row per newsletter workflow execution. Tracks the run lifecycle incl. the
-- two human suspend gates, ties the run to its Mastra workflow_run_id for
-- resume, and records the editorial scorecard + final content_item.

CREATE TABLE newsletter_runs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_run_id     TEXT UNIQUE NOT NULL,
  trigger_source      TEXT NOT NULL CHECK (trigger_source IN ('signal', 'schedule', 'web')),
  time_range          TEXT NOT NULL,
  story_count_target  INT NOT NULL,
  word_count_target   INT NOT NULL,
  audience_context    TEXT,
  status              TEXT NOT NULL DEFAULT 'running'
                      CHECK (status IN ('running', 'suspended_gate1', 'suspended_gate2',
                                        'suspended_hold', 'completed', 'failed', 'cancelled',
                                        'no_stories')),
  approved_story_ids  TEXT[],
  content_item_id     UUID REFERENCES content_items(id) ON DELETE SET NULL,
  requested_by        UUID REFERENCES team_members(id),
  requested_by_signal TEXT,
  shortlist           JSONB DEFAULT '[]',
  editorial_scores    JSONB DEFAULT '{}',
  total_word_count    INT,
  -- Web approval path (migration: 20260601000000_add_newsletter_web_gates):
  -- gate context persisted on suspend + the web → agents decision handoff slot.
  gate_message        TEXT,
  gate_draft_markdown TEXT,
  pending_decision    JSONB,
  -- Mailjet hand-off (migration: 20261220150000_newsletter_mailjet_handoff):
  -- the run's publication settings, kept so a resumed run still has them, and
  -- the Mailjet campaign *draft* id once the saved issue was handed off.
  mailjet_handoff       BOOLEAN NOT NULL DEFAULT FALSE,
  publication_name      TEXT,
  tagline               TEXT,
  from_bts              JSONB,
  mailjet_draft_id      TEXT,
  mailjet_handed_off_at TIMESTAMPTZ,
  -- Sending from HQ (migration: 20261226090000_newsletter_mailjet_send): what a
  -- director did with the draft from the review pane. Mailjet holds the campaign.
  mailjet_test_sent_at    TIMESTAMPTZ,
  mailjet_test_recipients TEXT[],
  mailjet_scheduled_for   TIMESTAMPTZ,
  mailjet_sent_at         TIMESTAMPTZ,
  mailjet_sent_by         UUID,
  mailjet_recipient_count INT,
  -- Discarded in HQ (migration: 20261226100000_newsletter_runs_discard).
  discarded_at          TIMESTAMPTZ,
  discarded_by          UUID,
  -- Missed Mailjet draft, made again from HQ (migration: 20261226110000_newsletter_mailjet_draft_request).
  mailjet_draft_requested_at TIMESTAMPTZ,
  mailjet_handoff_error TEXT,
  -- The feature image and the pictures to pick it from (migration: 20261228140000_newsletter_feature_image).
  feature_image_options JSONB,
  feature_image       JSONB,
  started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at        TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes               TEXT
);
-- Realtime-enabled so the /content page can show in-progress run status and
-- the agents-side gate listener can react to web decisions.

-- How each sent issue did and who joined or left the list (migration:
-- 20261229090000_newsletter_stats). The agents read Mailjet and save here;
-- HQ only reads. Team-only SELECT; service role writes.
CREATE TABLE newsletter_issue_stats (
  run_id               UUID PRIMARY KEY REFERENCES newsletter_runs(id) ON DELETE CASCADE,
  mailjet_campaign_id  BIGINT,
  list_id              BIGINT,
  list_name            TEXT,
  sent_at              TIMESTAMPTZ,
  sent                 INT NOT NULL DEFAULT 0,
  delivered            INT NOT NULL DEFAULT 0,
  opened               INT NOT NULL DEFAULT 0,
  clicked              INT NOT NULL DEFAULT 0,
  bounced              INT NOT NULL DEFAULT 0,
  blocked              INT NOT NULL DEFAULT 0,
  spam                 INT NOT NULL DEFAULT 0,
  unsubscribed         INT NOT NULL DEFAULT 0,
  links                JSONB NOT NULL DEFAULT '[]',
  read_error           TEXT,
  read_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE newsletter_subscriber_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id      BIGINT NOT NULL,
  list_name    TEXT,
  email        TEXT NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('joined', 'left')),
  occurred_at  TIMESTAMPTZ NOT NULL,
  recorded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (list_id, email, kind, occurred_at)
);
CREATE INDEX newsletter_subscriber_events_occurred_idx ON newsletter_subscriber_events (occurred_at DESC);

-- ============================================================
-- SOCIAL CAMPAIGNS (migration: 20260622000000_add_campaigns_schema)
-- ============================================================
-- The strategy layer above the content pipeline. social_accounts / brand_voice /
-- voice_snippets already exist (voice foundations, above). A campaign produces
-- ordered beats; each beat fans out into per-account, per-platform variants that
-- reuse content_items. Two new agents (Margot, Lex) drive it via Mastra workflows.

CREATE TABLE campaigns (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  name                 TEXT NOT NULL,
  objective            TEXT,
  status               TEXT NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft', 'strategy_approved', 'plan_approved',
                                         'active', 'paused', 'completed', 'archived')),
  strategy             JSONB NOT NULL DEFAULT '{}'::jsonb,  -- locks at app layer once plan_approved
  audience_filter      JSONB NOT NULL DEFAULT '{}'::jsonb,
  audience_persona     TEXT,
  start_date           DATE,
  duration_weeks       INT,
  posts_per_week       INT,
  post_slots           JSONB NOT NULL DEFAULT '{}'::jsonb,
  timezone             TEXT NOT NULL DEFAULT 'Australia/Melbourne',
  strategy_approved_at TIMESTAMPTZ,
  strategy_approved_by UUID REFERENCES team_members(id),
  plan_approved_at     TIMESTAMPTZ,
  plan_approved_by     UUID REFERENCES team_members(id),
  -- Step 7 strategy-workflow gate columns (20260623000000): the wizard can't
  -- reach the agents server, so the campaign row carries the gate handoff. A
  -- pending_decision of { decision: 'start' } launches the run; a gate resume
  -- payload advances it; gate_state holds the suspend preview; schedule_plan
  -- holds the approved (beat × account) schedule for Step 8 fan-out.
  workflow_run_id      TEXT,
  gate_state           JSONB,
  pending_decision     JSONB,
  schedule_plan        JSONB,
  created_by           UUID REFERENCES team_members(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER campaigns_updated_at
  BEFORE UPDATE ON campaigns
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_campaigns_status ON campaigns(status);
CREATE INDEX idx_campaigns_start  ON campaigns(start_date);

-- Realtime (20260624000000): the strategyGateWeb / variantGateWeb listeners react
-- to pending_decision writes via postgres_changes, so campaigns and content_items
-- must be in the publication. REPLICA IDENTITY FULL carries the JSONB gate columns.
ALTER TABLE campaigns REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE campaigns;
ALTER TABLE content_items REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE content_items;

-- Join: which accounts participate in a campaign (each beat fans out to all).
CREATE TABLE campaign_accounts (
  campaign_id       UUID NOT NULL REFERENCES campaigns(id)       ON DELETE CASCADE,
  social_account_id UUID NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
  PRIMARY KEY (campaign_id, social_account_id)
);

CREATE INDEX idx_campaign_accounts_campaign ON campaign_accounts(campaign_id);

-- Ordered platform-agnostic core messages. Variants live in content_items.
CREATE TABLE campaign_beats (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id   UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  sequence      INT  NOT NULL,
  title         TEXT,
  core_message  TEXT NOT NULL,
  rationale     TEXT,
  prefer_thread BOOLEAN NOT NULL DEFAULT false,
  status        TEXT NOT NULL DEFAULT 'planned'
                CHECK (status IN ('planned', 'generating', 'variants_ready', 'complete')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER campaign_beats_updated_at
  BEFORE UPDATE ON campaign_beats
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_campaign_beats_campaign ON campaign_beats(campaign_id);

-- Keyed reusable disclaimers Lex selects from. Shared across Social/Contracts/Compliance.
CREATE TABLE compliance_snippets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key         TEXT NOT NULL UNIQUE,
  label       TEXT,
  body        TEXT NOT NULL,
  version     TEXT NOT NULL DEFAULT '1.0',
  is_active   BOOLEAN NOT NULL DEFAULT true,
  applies_to  TEXT[] NOT NULL DEFAULT '{}',
  created_by  UUID REFERENCES team_members(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER compliance_snippets_updated_at
  BEFORE UPDATE ON compliance_snippets
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Editable per-platform limits (enforced in the app, not by constraint).
CREATE TABLE platform_specs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform            TEXT NOT NULL UNIQUE CHECK (platform IN ('linkedin', 'twitter_x')),
  max_chars           INT NOT NULL,
  premium_max_chars   INT,
  max_thread_segments INT,
  max_images_per_post INT,
  image_specs         JSONB NOT NULL DEFAULT '{}'::jsonb,
  hashtag_guidance    TEXT,
  notes               TEXT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER platform_specs_updated_at
  BEFORE UPDATE ON platform_specs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- content_items reused AS the variant: campaign/beat/account links + thread,
-- compliance, and approval state. source CHECK extended with 'margot','charlie'.
ALTER TABLE content_items
  ADD COLUMN IF NOT EXISTS campaign_id               UUID REFERENCES campaigns(id)           ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS beat_id                   UUID REFERENCES campaign_beats(id)      ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS social_account_id         UUID REFERENCES social_accounts(id)     ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_thread                 BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS char_count                INT,
  ADD COLUMN IF NOT EXISTS compliance_status         TEXT
    CHECK (compliance_status IN ('pending', 'cleared', 'flagged', 'overridden')),
  ADD COLUMN IF NOT EXISTS compliance_classification TEXT
    CHECK (compliance_classification IN ('educational', 'general_advice', 'personal_opinion')),
  ADD COLUMN IF NOT EXISTS needs_disclaimer          BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS disclaimer_snippet_id     UUID REFERENCES compliance_snippets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS compliance_rationale      TEXT,
  ADD COLUMN IF NOT EXISTS compliance_checked_at     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS compliance_overridden_by  UUID REFERENCES team_members(id),
  ADD COLUMN IF NOT EXISTS approved_by               UUID REFERENCES team_members(id),
  ADD COLUMN IF NOT EXISTS approved_at               TIMESTAMPTZ;

-- source CHECK now: manual, coordinator_agent, content_agent, archivist_agent, margot, charlie
ALTER TABLE content_items DROP CONSTRAINT IF EXISTS content_items_source_check;
ALTER TABLE content_items ADD CONSTRAINT content_items_source_check
  CHECK (source IN ('manual', 'coordinator_agent', 'content_agent', 'archivist_agent', 'margot', 'charlie'));

CREATE INDEX idx_content_items_campaign   ON content_items(campaign_id);
CREATE INDEX idx_content_items_beat       ON content_items(beat_id);
CREATE INDEX idx_content_items_account    ON content_items(social_account_id);
CREATE INDEX idx_content_items_compliance ON content_items(compliance_status);

-- Variant Gate 3 web-approval columns (migration: 20260622020000). The variant
-- editor renders gate_state and writes the decision to pending_decision; the
-- variantGateWeb listener claims it and resumes workflow_run_id. Mirrors the
-- newsletter_runs gate columns.
ALTER TABLE content_items
  ADD COLUMN IF NOT EXISTS workflow_run_id  TEXT,
  ADD COLUMN IF NOT EXISTS gate_state       JSONB,
  ADD COLUMN IF NOT EXISTS pending_decision JSONB;

-- The editor-chosen form of a daily social post (migration: 20260712000000).
-- Plain TEXT (not an enum) — the form vocabulary lives in application code and is
-- expected to grow; the next day's run reads recent forms to bias toward variety.
ALTER TABLE content_items
  ADD COLUMN IF NOT EXISTS post_form TEXT;

-- Ordered child rows of a threaded content_item.
CREATE TABLE thread_segments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_item_id UUID NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  sequence        INT  NOT NULL,
  body            TEXT NOT NULL,
  char_count      INT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (content_item_id, sequence)
);

CREATE TRIGGER thread_segments_updated_at
  BEFORE UPDATE ON thread_segments
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_thread_segments_item ON thread_segments(content_item_id);

-- Images at variant level, or (for threads) at segment level. Bytes in the
-- private Supabase bucket via packages/storage; this row holds path + alt + crop.
CREATE TABLE content_images (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_item_id   UUID NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  thread_segment_id UUID REFERENCES thread_segments(id) ON DELETE CASCADE,  -- NULL = applies to the post
  storage_path      TEXT NOT NULL,
  alt_text          TEXT,
  platform_crop     TEXT,
  sort_order        INT NOT NULL DEFAULT 0,
  source            TEXT NOT NULL DEFAULT 'upload' CHECK (source IN ('upload', 'ai_generated')),
  created_by        UUID REFERENCES team_members(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Provenance for source = 'ai_generated' (social post image step). All nullable.
  generation_group_id  UUID,          -- shared by every crop from one render
  image_brief          JSONB,         -- the validated brief
  assembled_prompt     TEXT,          -- the exact prompt sent (audit trail)
  brand_visual_version TEXT,
  model_id             TEXT,
  generation_ref       TEXT,          -- OpenRouter generation id, where returned
  cost_usd             NUMERIC(8,4),
  is_style_anchor      BOOLEAN NOT NULL DEFAULT false,
  review_outcome       TEXT CHECK (review_outcome IN ('kept', 'regenerated', 'removed', 'not_chosen')),
  alt_text_verdict     JSONB,         -- Lex on the alt text: { classification, needs_disclaimer, rationale, checked_at }
  -- Candidates (canon v1.1): up to three groups per run share a set; one is selected.
  candidate_set_id     UUID,
  candidate_index      SMALLINT,      -- concept order from the brief
  is_selected          BOOLEAN NOT NULL DEFAULT true,  -- consumers read selected rows only
  -- Headline cards (2026-11-20): square art beside a headline set by code. NULL card_type = image-only.
  card_type            TEXT CHECK (card_type IN ('headline', 'image_only')),
  headline             TEXT,          -- printed on the card
  kicker               TEXT,          -- label above the headline, from the story's category
  headline_verdict     JSONB,         -- Lex on the headline, same shape as alt_text_verdict
  master_path          TEXT           -- unmarked art the cards were composed from (1x1 or 16x9); NULL = master-16x9.png beside them
);

CREATE INDEX idx_content_images_item    ON content_images(content_item_id);
CREATE INDEX idx_content_images_segment ON content_images(thread_segment_id);
CREATE INDEX idx_content_images_generation_group ON content_images(generation_group_id) WHERE generation_group_id IS NOT NULL;
CREATE INDEX idx_content_images_candidate_set ON content_images(candidate_set_id) WHERE candidate_set_id IS NOT NULL;

-- Founder image actions from /content/[id]; contentImageRequestListener claims
-- each (pending -> working) and resolves it to done or failed. Kept as a record.
CREATE TABLE content_image_requests (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  content_item_id  UUID        NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  action           TEXT        NOT NULL CHECK (action IN ('regenerate', 'render_brief', 'recheck_alt_text', 'recompose')),
  brief            JSONB,      -- render_brief only
  card             JSONB,      -- recompose only: { generation_group_id, show_headline, headline, kicker }
  status           TEXT        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'working', 'done', 'failed')),
  error            TEXT,
  requested_by     UUID        REFERENCES team_members(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at     TIMESTAMPTZ,
  CONSTRAINT content_image_requests_brief_present CHECK (action <> 'render_brief' OR brief IS NOT NULL),
  CONSTRAINT content_image_requests_card_present CHECK (action <> 'recompose' OR card IS NOT NULL)
);

-- Manual post-hoc metrics, one row per published variant (UNIQUE), updated in place.
CREATE TABLE post_metrics (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_item_id UUID NOT NULL UNIQUE REFERENCES content_items(id) ON DELETE CASCADE,
  platform        TEXT,
  impressions     INT,
  reactions       INT,
  comments        INT,
  reposts         INT,
  clicks          INT,
  extra           JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by     UUID REFERENCES team_members(id)
);

CREATE INDEX idx_post_metrics_item ON post_metrics(content_item_id);

-- Views: campaign progress, the variant matrix, and the ready-to-post queue.
-- The queue is variants out of Gate 3 as cleared drafts; marking one posted is the sign-off.
CREATE VIEW v_campaign_overview AS
  SELECT
    c.id, c.name, c.objective, c.status, c.start_date, c.duration_weeks,
    (c.start_date + (c.duration_weeks * 7))                 AS end_date,
    ((c.start_date + (c.duration_weeks * 7)) - CURRENT_DATE) AS days_remaining,
    COUNT(ci.id)                                            AS total_variants,
    COUNT(ci.id) FILTER (WHERE ci.status = 'published')     AS published_count,
    COUNT(ci.id) FILTER (WHERE ci.status = 'scheduled')     AS scheduled_count,
    COUNT(ci.id) FILTER (WHERE ci.status = 'draft')         AS pending_count,
    COUNT(ci.id) FILTER (WHERE ci.compliance_status = 'flagged') AS flagged_count,
    c.slug
  FROM campaigns c
  LEFT JOIN content_items ci ON ci.campaign_id = c.id
  GROUP BY c.id
  ORDER BY c.start_date DESC;

CREATE VIEW v_campaign_matrix AS
  SELECT
    ci.id, ci.campaign_id, ci.beat_id,
    cb.sequence AS beat_sequence, cb.title AS beat_title,
    sa.id AS account_id, sa.display_name AS account_name, sa.platform,
    ci.type, ci.is_thread, ci.status, ci.scheduled_for,
    ci.compliance_status, ci.compliance_classification, ci.needs_disclaimer, ci.char_count,
    ci.slug
  FROM content_items ci
  JOIN campaign_beats cb  ON cb.id = ci.beat_id
  JOIN social_accounts sa ON sa.id = ci.social_account_id
  WHERE ci.campaign_id IS NOT NULL
  ORDER BY cb.sequence ASC, sa.display_name ASC;

CREATE VIEW v_ready_to_post AS
  SELECT
    ci.id, ci.campaign_id, ci.title, ci.body, ci.type, ci.is_thread, ci.scheduled_for,
    sa.display_name AS account_name, sa.platform, sa.profile_url,
    cs.body AS disclaimer_text
  FROM content_items ci
  JOIN social_accounts sa          ON sa.id = ci.social_account_id
  LEFT JOIN compliance_snippets cs ON cs.id = ci.disclaimer_snippet_id
  WHERE ci.status = 'draft' AND ci.campaign_id IS NOT NULL
    AND ci.gate_state IS NULL AND ci.compliance_status IN ('cleared', 'overridden')
  ORDER BY ci.scheduled_for ASC NULLS LAST;

-- RLS: authenticated OR service_role, consistent with the rest of the platform.
ALTER TABLE campaigns           ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_accounts   ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_beats      ENABLE ROW LEVEL SECURITY;
ALTER TABLE compliance_snippets ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_specs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE thread_segments     ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_images      ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_metrics        ENABLE ROW LEVEL SECURITY;

CREATE POLICY "campaigns_all"           ON campaigns           FOR ALL USING (auth.role() IN ('authenticated', 'service_role')) WITH CHECK (auth.role() IN ('authenticated', 'service_role'));
CREATE POLICY "campaign_accounts_all"   ON campaign_accounts   FOR ALL USING (auth.role() IN ('authenticated', 'service_role')) WITH CHECK (auth.role() IN ('authenticated', 'service_role'));
CREATE POLICY "campaign_beats_all"      ON campaign_beats      FOR ALL USING (auth.role() IN ('authenticated', 'service_role')) WITH CHECK (auth.role() IN ('authenticated', 'service_role'));
CREATE POLICY "compliance_snippets_all" ON compliance_snippets FOR ALL USING (auth.role() IN ('authenticated', 'service_role')) WITH CHECK (auth.role() IN ('authenticated', 'service_role'));
CREATE POLICY "platform_specs_all"      ON platform_specs      FOR ALL USING (auth.role() IN ('authenticated', 'service_role')) WITH CHECK (auth.role() IN ('authenticated', 'service_role'));
CREATE POLICY "thread_segments_all"     ON thread_segments     FOR ALL USING (auth.role() IN ('authenticated', 'service_role')) WITH CHECK (auth.role() IN ('authenticated', 'service_role'));
CREATE POLICY "content_images_all"      ON content_images      FOR ALL USING (auth.role() IN ('authenticated', 'service_role')) WITH CHECK (auth.role() IN ('authenticated', 'service_role'));
CREATE POLICY "post_metrics_all"        ON post_metrics        FOR ALL USING (auth.role() IN ('authenticated', 'service_role')) WITH CHECK (auth.role() IN ('authenticated', 'service_role'));
-- PODCAST INGESTION (migration: 20260606000000 add_podcast_ingestion)
-- ============================================================
-- news_sources gains a source_type discriminator + podcast config (feed_url is
-- now nullable; youtube sources use youtube_channel_url instead):
--   source_type TEXT 'rss'|'podcast'|'youtube' (default 'rss')
--   youtube_channel_url, transcribe_with_deepgram (default false),
--   preferred_transcript_lang (default 'en'), max_backfill_episodes (default 25),
--   max_episode_age_days

-- One row per ingested episode; transcript_text lives here for display + FTS,
-- embeddings live in transcript_segments.
CREATE TABLE podcast_episodes (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,  -- human-friendly URL handle (auto-generated on insert; see 20260716020000 migration)
  source_id             UUID REFERENCES news_sources(id) ON DELETE SET NULL,
  guid                  TEXT NOT NULL,
  title                 TEXT NOT NULL,
  description           TEXT,
  episode_url           TEXT,
  audio_url             TEXT,
  audio_mime_type       TEXT,
  duration_seconds      INT,
  youtube_url           TEXT,
  season                INT,
  episode_number        INT,
  image_url             TEXT,
  published_at          TIMESTAMPTZ,
  transcript_status     TEXT NOT NULL DEFAULT 'pending'
    CHECK (transcript_status IN ('pending','resolving','transcribing','available','failed','skipped')),
  transcript_source     TEXT CHECK (transcript_source IN ('feed_tag','youtube','deepgram','manual')),
  transcript_format     TEXT CHECK (transcript_format IN ('json','vtt','srt','html','text')),
  transcript_lang       TEXT,
  transcript_text       TEXT,
  transcript_raw_url    TEXT,
  has_timestamps        BOOLEAN NOT NULL DEFAULT false,
  deepgram_request_id   TEXT,
  transcript_error      TEXT,
  ingestion_origin      TEXT NOT NULL DEFAULT 'feed' CHECK (ingestion_origin IN ('feed','brief','manual')),
  curator_note          TEXT,
  topic_tags            TEXT[] NOT NULL DEFAULT '{}',
  transcript_fetched_at TIMESTAMPTZ,
  embedded_at           TIMESTAMPTZ,
  -- Web-requested re-run / intelligence action; claimed atomically by
  -- podcastActionListener (see 20260607000000 + 20260716010000).
  pending_action        TEXT CHECK (pending_action IN ('refetch','deepgram','retry','summarize')),
  -- Episode intelligence (Phase 1: summary; Phase 2: takeaways). The drafts live
  -- on the row; summary_status gates client visibility (publish-wall) for both.
  -- See 20260716010000 (summary) and 20260721000000 (takeaways).
  episode_summary       TEXT,
  -- [{ "text": string, "start_seconds": number | null }] — always an array.
  key_takeaways         JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- [{ "title": string, "start_seconds": number }] chronological — chapter rail. See 20260721020000.
  chapters              JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- 'generating'/'failed' are the durable in-flight/failure signals (async pass on
  -- the agent server); see 20260721050000.
  summary_status        TEXT NOT NULL DEFAULT 'none' CHECK (summary_status IN ('none','generating','proposed','approved','failed')),
  summary_lex_verdict   JSONB,
  summary_generated_at  TIMESTAMPTZ,
  summary_approved_at   TIMESTAMPTZ,
  summary_approved_by   UUID REFERENCES team_members(id),
  -- Episode relevance (podcast-tuned fork of Rex's news rubric, scored from the
  -- brief). Director/ops metadata — not gated by summary_status. See 20260721010000.
  relevance_score       NUMERIC(3,2),
  category              TEXT CHECK (category IS NULL OR category IN ('regulatory','corporate','macro','international')),
  relevance_metadata    JSONB,  -- dimension scores, flags, reasoning, rubric_version
  -- Cross-link entities (C3): { "companies": [{ "id", "slug", "name" }] } — a
  -- deterministic gazetteer match of the transcript against known CRM companies.
  -- Director/ops metadata; deliberately absent from v_episode_library. See 20260724010000.
  mentioned_entities    JSONB NOT NULL DEFAULT '{}'::jsonb,
  fts                   TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', coalesce(transcript_text, ''))) STORED,
  created_by            UUID REFERENCES team_members(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Dedupe: UNIQUE (source_id, guid) WHERE source_id IS NOT NULL (feed episodes);
-- UNIQUE (guid) WHERE source_id IS NULL (ad-hoc/brief episodes). Plus indexes on
-- deepgram_request_id, transcript_status, published_at, and a GIN index on fts.

-- Chunked, embedded transcript content for RAG. start/end seconds NULL when the
-- source had no timestamps; present for json/vtt/srt/deepgram (deep-links).
CREATE TABLE transcript_segments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id    UUID NOT NULL REFERENCES podcast_episodes(id) ON DELETE CASCADE,
  segment_index INT NOT NULL,
  start_seconds NUMERIC(10,2),
  end_seconds   NUMERIC(10,2),
  speaker       TEXT,                       -- primary speaker: owns >= 75% of content chars
  speakers      TEXT[] NOT NULL DEFAULT '{}', -- everyone in the segment, first-appearance order
  content       TEXT NOT NULL,              -- mixed-speaker: one turn per line, `[Name] ` prefix
  token_count   INT,
  embedding     VECTOR(1536),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Indexes: btree on episode_id; HNSW (embedding vector_cosine_ops); GIN on speakers.

-- Per-utterance transcript with raw diarisation labels and the label → name map
-- (migration 20261013000000_turn_aware_transcript_segments). Off podcast_episodes
-- because that table is on realtime. timing 'interpolated' marks backfilled rows
-- whose inner timestamps are estimated from the old segment boundaries.
CREATE TABLE podcast_transcript_utterances (
  episode_id   UUID PRIMARY KEY REFERENCES podcast_episodes(id) ON DELETE CASCADE,
  timing       TEXT NOT NULL CHECK (timing IN ('deepgram', 'interpolated')),
  utterances   JSONB NOT NULL,                -- [{ start, end, label, speaker, text }]
  speaker_map  JSONB NOT NULL DEFAULT '{}',   -- { "Speaker 0": "Jeff Snider" }
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Views: v_podcast_ingestion_status (health dashboard),
-- v_episodes_awaiting_action (stuck/errored episodes for Simon), and
-- v_episode_library (client-safe reader view — approved episodes + safe fields
-- only; the Q1/D2 boundary, migration 20260721040000).
-- RPC: vector_search_transcripts(query_embedding, match_threshold, match_count,
-- filter_days) — cosine search returning one row per matching segment, joined to
-- episode + source for title/provenance/timestamp.

-- Podcast collections — "briefing packs" (migration:
-- 20260724000000_add_podcast_collections; podcast-pages-review B4). A named,
-- ordered set of episodes with a short intro; manual assembly, no approval gate.
CREATE TABLE podcast_collections (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        TEXT NOT NULL DEFAULT '',           -- set_slug('title') on INSERT
  title       TEXT NOT NULL,
  intro       TEXT,
  created_by  UUID REFERENCES auth.users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- One row per (collection, episode); rendered/reordered by position. Cascades
-- both ways so a deleted pack or episode leaves no orphan.
CREATE TABLE podcast_collection_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id UUID NOT NULL REFERENCES podcast_collections(id) ON DELETE CASCADE,
  episode_id    UUID NOT NULL REFERENCES podcast_episodes(id) ON DELETE CASCADE,
  position      INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (collection_id, episode_id)
);


-- ============================================================
-- ECONOMIC INDICATORS (migration: 20260620000000_add_economic_indicators)
-- ============================================================
-- Slow-moving macro series (money supply, inflation, policy rates) persisted as
-- a time series, beneath the live tickers. Source-discriminated registry +
-- ingestion-agnostic observation table with revision/supersession handling.
-- Spec: docs/features/economic-indicators/.

-- Registry: one row per tracked series.
CREATE TABLE economic_indicators (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                   TEXT NOT NULL,
  short_label            TEXT NOT NULL,
  region                 TEXT NOT NULL CHECK (region IN ('au','us','global')),
  category               TEXT NOT NULL CHECK (category IN ('policy_rate','money_supply','inflation','activity')),
  provider               TEXT NOT NULL CHECK (provider IN ('fred','rba','abs','oecd','stooq','gold_api')),
  provider_series_code   TEXT,                     -- FRED series_id, e.g. 'M2SL'
  provider_table_ref     TEXT,                     -- RBA/ABS table or dataflow ref, e.g. 'D3'
  unit                   TEXT NOT NULL,            -- 'percent','aud_billion','usd_billion','index'
  decimals               INT  NOT NULL DEFAULT 2,
  -- Operational poll cadence (how often we hit the API), NOT the data's natural
  -- frequency. Natural frequency is computed in v_indicator_latest, never stored.
  poll_frequency         TEXT NOT NULL DEFAULT 'daily' CHECK (poll_frequency IN ('daily','weekly')),
  alert_on_new_print     BOOLEAN NOT NULL DEFAULT TRUE,
  alert_change_threshold NUMERIC,                  -- NULL = print-only
  is_active              BOOLEAN NOT NULL DEFAULT TRUE,
  notes                  TEXT,
  created_by             UUID REFERENCES team_members(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Observation time series: one row per (indicator, period, vintage). Append/
-- supersede-only — no updated_at, never edited in place (clean audit trail).
-- period_date is normalised to the FIRST day of the period (see adapter-contract.md);
-- released_at is when the provider published (v1: workflow substitutes fetch date).
CREATE TABLE indicator_observations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  indicator_id     UUID NOT NULL REFERENCES economic_indicators(id) ON DELETE CASCADE,
  period_date      DATE NOT NULL,
  value            NUMERIC(18,4) NOT NULL,
  released_at      DATE NOT NULL,
  is_current       BOOLEAN NOT NULL DEFAULT TRUE,   -- latest vintage of this period
  is_revision      BOOLEAN NOT NULL DEFAULT FALSE,  -- supersedes an earlier value for this period
  superseded_value NUMERIC(18,4),
  source           TEXT NOT NULL CHECK (source IN ('fred','rba','abs','oecd','stooq','gold_api','manual')),
  raw              JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Trigger: economic_indicators_updated_at (BEFORE UPDATE → update_updated_at()).
-- Indexes: idx_indicator_obs_indicator (indicator_id);
--          idx_indicator_obs_period (indicator_id, period_date DESC);
--          idx_indicator_obs_current (indicator_id, is_current) WHERE is_current;
--          uq_indicator_obs_vintage UNIQUE (indicator_id, period_date, released_at);
--          idx_economic_indicators_region (region);
--          idx_economic_indicators_active (is_active) WHERE is_active.
-- RLS: "<table>_all" FOR ALL to authenticated + service_role (agents poll via service_role).
-- Seed: six v1 indicators (RBA cash rate, Fed funds, US M2, AU broad money, US CPI;
--       AU CPI seeded is_active=false until the ABS adapter exists).
--       + activity category (migration 20260621000000): US Manufacturing Activity
--       (Philly Fed, FRED, live) and AU Business Confidence (OECD, is_active=false
--       until an 'oecd' SDMX adapter exists).

-- Views:
--   v_indicator_series — current-vintage observations for an indicator, oldest→newest
--     (sparklines + Rex). Columns: indicator_id, short_label, period_date, value, released_at.
--   v_indicator_sparkline — one row per indicator, full current history aggregated into
--     parallel arrays (period_date[], value[], released_at[]), oldest→newest. The dashboard
--     reads this rather than v_indicator_series so the response is one row per key and
--     PostgREST's max_rows cap cannot truncate it (migration 20261205000000).
--   v_client_indicator_latest — Minute's read: one row per active indicator, its latest
--     current observation, the current observation before it, and change = latest - previous
--     (null when only one is held). Keyed by short_label; the adapter derives the macro:
--     metric key. security_invoker, read through the *_client_read policies
--     (migration 20261212040000).
--   v_indicator_latest — one row per active indicator: current value, change-since-prior,
--     YoY (via a calendar-year period_date join — frequency-agnostic, gap-tolerant),
--     and a computed cadence (median gap between PERIODS → expected_next_release).
--     Cadence is derived from period_date spacing, not released_at: v1 substitutes
--     the fetch date for released_at, so a backfill shares one release date and its
--     release gaps are all 0 (migration 20260707000000). Nothing stored. Component
--     picks the YoY column by category: yoy_change (policy_rate, pp) vs
--     yoy_pct_change (inflation = the rate; money_supply = the debasement rate).


-- ============================================================
-- ON-CHAIN INDICATORS (migration: 20260621170000_add_onchain_indicators)
-- ============================================================
-- Bitcoin network & on-chain metrics (hash rate, difficulty, Hash Ribbons, fee
-- share, pool concentration, MVRV, realised price, active addresses). Sibling of
-- economic_indicators, reusing its registry + observation-series pattern, but a
-- SEPARATE table: on-chain data is daily (no period-vs-release gap) and several
-- DISPLAY metrics are DERIVED from others. Spec: docs/features/onchain-indicators/.
--
-- STORAGE: onchain_observations holds ONLY raw fetched series. Derived display
-- metrics (fee_share, realised_price, hash_ribbons) are computed in the views,
-- never stored. MVRV is fetched directly from Coin Metrics (a normal fetched row).

-- Registry: one row per indicator — display metrics AND the raw inputs that feed
-- derived ones (is_displayed=false). Derived rows have provider=NULL + a
-- derivation_spec and are never polled.
CREATE TABLE onchain_indicators (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key                   TEXT NOT NULL UNIQUE,          -- stable slug, e.g. 'hash_rate'
  name                  TEXT NOT NULL,
  short_label           TEXT NOT NULL,
  metric_group          TEXT NOT NULL CHECK (metric_group IN ('network_security','behaviour_valuation','market_snapshot','trend_valuation','etf_flows')),
  derivation            TEXT NOT NULL DEFAULT 'fetched' CHECK (derivation IN ('fetched','derived')),
  provider              TEXT CHECK (provider IN ('mempool','coinmetrics','coingecko','alternative_me','bgeometrics','sosovalue')),  -- NULL for derived
  provider_metric_code  TEXT,                          -- e.g. BGeometrics 'realized-cap'; NULL for derived
  derivation_spec       JSONB NOT NULL DEFAULT '{}'::jsonb,  -- documents derived formula; NOT executed
  unit                  TEXT NOT NULL,                 -- 'eh_s','ratio','usd','percent','count','signal','btc','usd_million','usd_billion'
  decimals              INT  NOT NULL DEFAULT 2,
  poll_frequency        TEXT NOT NULL DEFAULT 'daily' CHECK (poll_frequency IN ('daily')),
  is_displayed          BOOLEAN NOT NULL DEFAULT TRUE, -- true = headline card; false = raw input
  alert_config          JSONB NOT NULL DEFAULT '{}'::jsonb,  -- what proposes a content beat
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  notes                 TEXT,
  created_by            UUID REFERENCES team_members(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Derived rows carry no provider; fetched rows must have one.
  CONSTRAINT onchain_derivation_provider CHECK (
    (derivation = 'derived' AND provider IS NULL) OR
    (derivation = 'fetched' AND provider IS NOT NULL)
  )
);

-- Observation time series: raw fetched values only. One row per (indicator, day,
-- vintage). Append/supersede-only — no updated_at. observed_at is the UTC day the
-- value pertains to. value is NUMERIC(24,6) (realised cap ~1e12; ratios precise).
CREATE TABLE onchain_observations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  indicator_id     UUID NOT NULL REFERENCES onchain_indicators(id) ON DELETE CASCADE,
  observed_at      DATE NOT NULL,
  value            NUMERIC(24,6) NOT NULL,
  is_current       BOOLEAN NOT NULL DEFAULT TRUE,   -- latest vintage for this observed_at
  is_revision      BOOLEAN NOT NULL DEFAULT FALSE,
  superseded_value NUMERIC(24,6),
  source           TEXT NOT NULL CHECK (source IN ('mempool','coinmetrics','coingecko','alternative_me','bgeometrics','sosovalue')),
  raw              JSONB NOT NULL DEFAULT '{}'::jsonb,
  ingested_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Trigger: onchain_indicators_updated_at (BEFORE UPDATE → update_updated_at()).
-- Indexes: idx_onchain_obs_indicator (indicator_id);
--          idx_onchain_obs_observed (indicator_id, observed_at DESC);
--          idx_onchain_obs_current (indicator_id, is_current) WHERE is_current;
--          uq_onchain_obs_vintage UNIQUE (indicator_id, observed_at, ingested_at);
--          uq_onchain_obs_current UNIQUE (indicator_id, observed_at) WHERE is_current
--            — one current vintage per day; the views join the series on observed_at
--            and duplicates multiply through them (migration 20260824110000);
--          idx_onchain_indicators_group (metric_group);
--          idx_onchain_indicators_active (is_active) WHERE is_active;
--          idx_onchain_indicators_displayed (is_displayed) WHERE is_displayed.
-- RLS: "<table>_all" FOR ALL to authenticated + service_role (agents poll via service_role).
-- Seed: 8 display metrics (hash_rate, next_difficulty_adjustment, pool_concentration_top,
--       fee_share[derived], hash_ribbons[derived], mvrv, realised_price[derived],
--       active_addresses) + 5 raw inputs (miner_revenue_total, miner_fees_total,
--       realised_cap, supply, difficulty).
-- Migration 20260704160000_add_bitcoin_snapshot_indicators: widened provider/source
--   CHECKs (+coingecko, +alternative_me) and metric_group CHECK (+market_snapshot);
--   seeded block_height (mempool), btc_price_aud (coingecko), fear_greed
--   (alternative_me). These three are displayed LIVE (fetched at send time) in the
--   market_report email rather than read from the last poll — see
--   apps/agents/src/lib/report/runMarketReport.ts — but still accumulate daily
--   history here via the normal onchain_poll routine.
-- Migration 20260708000000_add_btc_trend_valuation: added metric_group 'trend_valuation'
--   and seeded a BTC/USD close raw input (btc_price_usd, CM PriceUSD, is_displayed=false)
--   plus 8 derived display metrics — ma_50d, ma_200d, ma_200w, mayer_multiple, ma_cross
--   (signal), rsi_14, realized_vol_30d, drawdown_from_high — all computed in v_btc_trend.
--   Bumped the onchain_poll routine's backfill_days to 2600 so the 200-week window and
--   the drawdown high populate on first ingest. The coinmetrics adapter now sends an
--   explicit start_time window (see adapter note) so a deep backfill returns RECENT days.
-- Migration 20260810000000_add_etf_flow_indicators: widened provider/source CHECKs
--   (+sosovalue) and metric_group CHECK (+etf_flows); seeded etf_net_flow (daily net
--   flow, USD millions) and etf_net_assets (total net assets, USD billions) from
--   SoSoValue, plus the derived etf_flow_streak. NOT on-chain data — TradFi fund flows
--   reusing these tables for the machinery only, like market_snapshot. Stored SCALED
--   (millions/billions, not raw dollars) so the report's plain number formatting stays
--   readable; the adapter divides. Excluded from the /dashboard on-chain panel; they
--   render as the market_report email's "ETF Flows" section. Needs SOSOVALUE_API_KEY.

-- Views:
--   v_onchain_series — current observations per indicator, oldest→newest (sparklines + Rex).
--     Columns: indicator_id, key, short_label, observed_at, value.
--   v_onchain_sparkline — one row per indicator, its last 365 current observations
--     aggregated into parallel arrays (observed_at[], value[]), oldest→newest. The dashboard
--     reads this: v_onchain_series runs to ~11k rows and a capped read returned only
--     `supply`, blanking every sparkline (migration 20261205000000).
--   v_client_onchain_latest — Minute's read: one row per active, displayed indicator, its
--     latest current observation, the one before it, and change = latest - previous
--     (null when only one is held). security_invoker (migration 20261212040000).
--   v_hash_ribbons — 30d/60d MA of hash_rate, spread_pct, and signal
--     (capitulation/recovery/neutral). NB: ROWS BETWEEN N PRECEDING counts ROWS not
--     calendar days — assumes daily-contiguous hash_rate rows (a polling gap shortens
--     the window). Only emits once 60 days of history exist.
--   v_btc_trend — per-day trend metrics from the btc_price_usd close series:
--     ma_50d, ma_200d, ma_200w (1400-day SMA proxy), mayer_multiple, ma_cross_spread_pct
--     + above_200d flag, realized_vol_30d (annualised), rsi_14 (Cutler SMA), drawdown_pct
--     (from running high), realized_vol_90d (annualised; appended last by migration
--     20261220200000 — the /prepare fact btc_realised_vol_90d reads it). Same ROWS-window
--     caveat as v_hash_ribbons. Each metric is NULL until its window has enough contiguous
--     days.
--   v_btc_trend_metrics — latest v_btc_trend row unpivoted to one row per trend metric,
--     shaped exactly like v_onchain_dashboard (with day-over-day deltas; the ma_cross
--     signal is above/below/cross_up/cross_down from the latest-vs-prior transition).
--   v_etf_flow_streak — the current unbroken run of same-direction ETF sessions ending
--     at the latest etf_net_flow observation: observed_at, streak_sessions, direction
--     (inflow/outflow/flat), streak_total. Reads only the rows that exist, so a weekend
--     or market holiday neither breaks nor extends a run.
--   v_onchain_dashboard — one row per DISPLAY metric (fetched + derived), uniform shape:
--     key, name, short_label, metric_group, unit, decimals, value, observed_at,
--     change_since_prior, pct_change_since_prior, days_since_observed, signal. Fetched
--     read their latest current observation (with day-over-day deltas); derived
--     (fee_share, realised_price, hash_ribbons, etf_flow_streak) are computed inline; the
--     trend_valuation rows are unioned in from v_btc_trend_metrics. Non-trend derived
--     metrics carry NULL deltas; trend metrics carry deltas. etf_flow_streak's signal
--     states the run ('5 sessions inflow') — a description, never an implication.

-- ============================================================
-- SOCIAL DRAFT FEEDBACK (migration: 20260717010000_add_content_feedback)
-- ============================================================
-- Founder feedback on generated social drafts, distilled into durable
-- per-account guidelines injected into every future generation. The /content/[id]
-- review page inserts raw feedback; a Realtime listener on the agents server
-- (feedbackDistillListener) claims undistilled rows and rewrites the account's
-- guideline list via the editorial agent. Guidelines are editable in Brand Hub.

-- Raw feedback log. platform / post_form denormalised and the draft text
-- snapshotted at submit time so the distiller needs no joins. distilled_at is
-- the distiller's claim column (NULL = not yet folded into guidelines).
CREATE TABLE content_feedback (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  content_item_id   UUID        REFERENCES content_items(id) ON DELETE SET NULL,
  social_account_id UUID        NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
  platform          TEXT        NOT NULL
                      CHECK (platform IN ('linkedin', 'twitter_x')),
  post_form         TEXT,                              -- denormalised from content_items
  verdict           TEXT        CHECK (verdict IN ('positive', 'negative')),  -- optional quick verdict
  feedback          TEXT        NOT NULL,
  draft_excerpt     TEXT,                              -- snapshot of the draft the feedback referred to
  created_by        UUID        REFERENCES auth.users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  distilled_at      TIMESTAMPTZ                        -- NULL = not yet folded into guidelines
);

-- The distilled state: one row per social account, a compact JSONB string[] of
-- standing guidelines. Deliberately NOT a key inside social_accounts.voice_profile
-- (that JSONB is human-curated override data with merge semantics). updated_by
-- NULL = the distiller wrote it; non-NULL = a human edited it in Brand Hub.
CREATE TABLE account_feedback_guidelines (
  social_account_id UUID        PRIMARY KEY REFERENCES social_accounts(id) ON DELETE CASCADE,
  guidelines        JSONB       NOT NULL DEFAULT '[]'::jsonb,  -- string[]
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by        UUID        REFERENCES auth.users(id)      -- NULL = distiller wrote it
);

-- Indexes: idx_content_feedback_undistilled (social_account_id) WHERE distilled_at IS NULL;
--          idx_content_feedback_item (content_item_id).
-- RLS: "<table>_all" FOR ALL to authenticated + service_role on both tables.
-- Realtime: content_feedback REPLICA IDENTITY FULL + added to supabase_realtime
--   publication (wakes the agents-side feedbackDistillListener on INSERT).


-- ============================================================
-- FINDINGS ENGINE (migration: 20260720000000_add_findings_engine)
-- ============================================================
-- Deterministic config + persisted daily report for the market-report insight
-- layer (docs/features/findings-engine-spec.md). Findings are computed in
-- apps/agents/src/lib/findings/, scored for materiality, narrated by the
-- internal marketAnalyst agent, linted mechanically, and reviewed by Lex before
-- the narration is allowed into the report email.
--
-- Metric keys: onchain_indicators.key as-is; macro series use
-- 'macro:<slug(short_label)>' (macroMetricKey in @platform/shared).

-- Per-group scoring config: thesis weight (static CFO/liquidity-thesis prior),
-- volatility class (drives the persistence guard), and the vocabulary the
-- narrator MAY use. 'capitulation'/'recovery' appear in NO group's vocab by
-- design — they attach only to a hash-ribbons state-transition finding.
CREATE TABLE finding_metric_config (
  metric_group   TEXT PRIMARY KEY,                    -- onchain metric_group / macro category
  thesis_weight  NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  vol_class      TEXT NOT NULL DEFAULT 'low' CHECK (vol_class IN ('low','high')),
  allowed_vocab  TEXT[] NOT NULL DEFAULT '{}',
  notes          TEXT
);

-- Declared divergence pairs (curated only — never all-pairs). The finding fires
-- when the trailing correlation flips sign or |corr| falls below break_threshold.
CREATE TABLE finding_divergence_pairs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  primary_key       TEXT NOT NULL,                    -- unified metric key
  secondary_key     TEXT NOT NULL,
  expected_sign     TEXT NOT NULL CHECK (expected_sign IN ('positive','negative')),
  corr_window_days  INT  NOT NULL DEFAULT 60,
  break_threshold   NUMERIC(3,2) NOT NULL DEFAULT 0.35,
  thesis_note       TEXT,
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (primary_key, secondary_key)
);

-- Named threshold crossings (pre-registered levels only). valuation_sensitive
-- rows route the narration through Lex. btc_price_usd × ma_200w is a dynamic
-- threshold computed in code against v_btc_trend, not seeded here.
CREATE TABLE finding_thresholds (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  metric_key        TEXT NOT NULL,
  level_name        TEXT NOT NULL,
  level_value       NUMERIC NOT NULL,
  cross_direction   TEXT NOT NULL CHECK (cross_direction IN ('up','down','either')),
  compliance_class  TEXT NOT NULL DEFAULT 'valuation_sensitive'
                    CHECK (compliance_class IN ('informational','valuation_sensitive')),
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (metric_key, level_name)
);

-- Human watch boosts (curator-note analogue): temporarily lifts thesis_weight
-- for a group or declared pair. No UI — rows are inserted directly.
CREATE TABLE finding_watch (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type TEXT NOT NULL CHECK (target_type IN ('metric_group','pair')),
  target_ref  TEXT NOT NULL,                          -- group name, or 'primary|secondary'
  boost       NUMERIC(3,2) NOT NULL DEFAULT 1.50,
  note        TEXT,                                   -- WHY — retained as audit context
  created_by  UUID REFERENCES team_members(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at  TIMESTAMPTZ
);

-- The persisted daily report. One row per date (upsert on as_of). published =
-- narration passed lint + Lex and went into the email; held = withheld (email
-- sent without it); error = the pipeline failed before producing a narration.
CREATE TABLE market_reports (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  as_of              DATE NOT NULL UNIQUE,            -- UTC date
  status             TEXT NOT NULL CHECK (status IN ('published','held','error')),
  report_mode        TEXT NOT NULL CHECK (report_mode IN ('normal','quiet')),
  narration_markdown TEXT,
  findings           JSONB NOT NULL DEFAULT '[]',     -- selected Finding records (audit trail)
  ops_findings       JSONB NOT NULL DEFAULT '[]',     -- staleness set — ops only, never narrated
  lint_result        JSONB,
  lex_result         JSONB,
  emailed            BOOLEAN NOT NULL DEFAULT FALSE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()  -- market_reports_updated_at trigger
);

-- Indexes: idx_finding_watch_active (expires_at).
-- RLS: "<table>_all" FOR ALL to authenticated + service_role on all five tables.

-- ============================================================
-- MARKET REPORT FEEDBACK (migration: 20260720020000_add_market_report_feedback)
-- ============================================================
-- Founder feedback on market-report narrations → distilled standing guidelines
-- injected into every future narration. Mirrors the social-draft loop.

CREATE TABLE market_report_feedback (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  market_report_id   UUID        REFERENCES market_reports(id) ON DELETE SET NULL,
  verdict            TEXT        CHECK (verdict IN ('positive', 'negative')),  -- optional quick verdict
  feedback           TEXT        NOT NULL,
  narration_excerpt  TEXT,                              -- snapshot of the narration the feedback referred to
  created_by         UUID        REFERENCES auth.users(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  distilled_at       TIMESTAMPTZ                        -- NULL = not yet folded into guidelines (claim column)
);

-- The distilled state — a SINGLETON row (one report stream), a compact JSONB
-- string[] injected into every future narration. updated_by NULL = distiller.
CREATE TABLE market_report_guidelines (
  id          SMALLINT    PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  guidelines  JSONB       NOT NULL DEFAULT '[]'::jsonb,  -- string[]
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by  UUID        REFERENCES auth.users(id)
);

-- Indexes: idx_market_report_feedback_undistilled (created_at) WHERE distilled_at IS NULL;
--          idx_market_report_feedback_report (market_report_id).
-- RLS: "<table>_all" FOR ALL to authenticated + service_role on both tables.
-- Realtime: market_report_feedback REPLICA IDENTITY FULL + added to
--   supabase_realtime publication (wakes marketReportFeedbackListener on INSERT).


-- ============================================================
-- LINKEDIN POSTING (migration: 20260725000000_add_social_credentials)
-- ============================================================
-- OAuth credentials for API publishing, one per social_accounts row
-- (LinkedIn-only for now). Access tokens (60-day lifetime) live in Supabase
-- Vault, NOT here: they can post publicly as a founder, so only the vault
-- secret's UUID is stored. The vault schema is unreachable over PostgREST, so
-- the three SECURITY DEFINER wrappers below are the only door — and the read
-- wrapper is service_role-only, so the web app can store a token it can never
-- read back.
-- Spec: docs/features/linkedin-posting/feature-spec.md

CREATE TABLE social_credentials (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  social_account_id    UUID        NOT NULL UNIQUE
                                   REFERENCES social_accounts(id) ON DELETE CASCADE,
  provider             TEXT        NOT NULL DEFAULT 'linkedin'
                                   CHECK (provider IN ('linkedin')),
  -- vault.secrets.id holding the OAuth access token. No FK: vault.secrets is
  -- extension-owned. delete_social_credential() keeps the two in step.
  access_token_id      UUID        NOT NULL,
  author_urn           TEXT        NOT NULL,   -- urn:li:person:… or urn:li:organization:…
  scopes               TEXT[],
  expires_at           TIMESTAMPTZ NOT NULL,
  connected_by         UUID        REFERENCES team_members(id),
  last_error           TEXT,
  last_error_at        TIMESTAMPTZ,
  consecutive_failures INT         NOT NULL DEFAULT 0,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Vault wrappers (SECURITY DEFINER, pinned search_path):
--   store_social_credential(social_account_id, author_urn, token, expires_at,
--     scopes, connected_by, provider) → creates or rotates the vault secret and
--     upserts the row in one call. GRANT: authenticated, service_role.
--   social_credential_token(social_account_id) → decrypted token.
--     GRANT: service_role ONLY (the agents publish poller).
--   delete_social_credential(social_account_id) → drops row + ciphertext.
--     GRANT: authenticated, service_role.

-- Short-lived CSRF state for the web OAuth flow: written by
-- /api/integrations/linkedin/start, consumed (deleted) by the callback,
-- which rejects states older than 10 minutes.
CREATE TABLE oauth_states (
  state             TEXT        PRIMARY KEY,
  social_account_id UUID        NOT NULL
                                REFERENCES social_accounts(id) ON DELETE CASCADE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Publish tracking consumed by socialPublishListener. publish_locked_at is
-- the atomic claim marker: the poller only posts after flipping it from
-- NULL, so overlapping ticks can never double-post.
ALTER TABLE content_items
  ADD COLUMN IF NOT EXISTS publish_error     TEXT,
  ADD COLUMN IF NOT EXISTS publish_attempts  INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS publish_locked_at TIMESTAMPTZ;

CREATE INDEX idx_content_scheduled_due
  ON content_items (scheduled_for)
  WHERE status = 'scheduled' AND publish_locked_at IS NULL;

-- Triggers: social_credentials_updated_at (update_updated_at).
-- RLS: "<table>_all" FOR ALL to authenticated + service_role on both tables.


-- ============================================================
-- ECOSYSTEM SIGNALS (migration: 20260729000000_add_ecosystem_signals)
-- Spec: docs/features/ecosystem/ecosystem-signal-feature.md
--
-- A separate layer over the Ecosystem registers: typed watches on a
-- product/advisor row, and the changes an adapter detected. Nothing
-- here writes back to the registers. Detection commits payload/title/
-- dedup_key first; summary, materiality, severity and compliance_class
-- are nullable so a change survives an LLM outage un-narrated.
-- ============================================================

CREATE TABLE ecosystem_watches (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  product_service_id   UUID        REFERENCES products_services(id) ON DELETE CASCADE,
  advisor_partner_id   UUID        REFERENCES advisors_partners(id) ON DELETE CASCADE,
  watch_type           TEXT        NOT NULL CHECK (watch_type IN (
                         'regulatory_register', 'github_release', 'github_advisory',
                         'github_repo', 'rss', 'newsletter', 'status_page', 'attestation',
                         'policy_diff'
                       )),
  label                TEXT        NOT NULL,
  config               JSONB       NOT NULL DEFAULT '{}'::jsonb,  -- shapes typed in @platform/shared
  source_url           TEXT,
  enabled              BOOLEAN     NOT NULL DEFAULT TRUE,
  check_frequency      TEXT        NOT NULL DEFAULT 'daily'       -- realtime = never polled
                         CHECK (check_frequency IN ('realtime', 'hourly', 'daily', 'weekly')),
  last_checked_at      TIMESTAMPTZ,
  last_change_at       TIMESTAMPTZ,
  last_state           JSONB,                                     -- the diff anchor
  consecutive_failures INT         NOT NULL DEFAULT 0,
  health               TEXT        NOT NULL DEFAULT 'healthy'
                         CHECK (health IN ('healthy', 'degraded', 'failing')),
  centrality           NUMERIC(3,2) NOT NULL DEFAULT 1.00         -- explicit materiality weight
                         CHECK (centrality > 0 AND centrality <= 2),
  owner_id             UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  notes                TEXT,
  created_by           UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ecosystem_watches_one_parent
    CHECK (num_nonnulls(product_service_id, advisor_partner_id) = 1)
);

-- Indexes: idx_watches_product, idx_watches_advisor, idx_watches_health, and
-- idx_watches_due (enabled, check_frequency, last_checked_at) for the scan tick.

CREATE TABLE ecosystem_changes (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  watch_id           UUID        NOT NULL REFERENCES ecosystem_watches(id) ON DELETE CASCADE,
  product_service_id UUID        REFERENCES products_services(id) ON DELETE CASCADE,  -- denormalised
  advisor_partner_id UUID        REFERENCES advisors_partners(id) ON DELETE CASCADE,  -- denormalised
  entity_name        TEXT        NOT NULL,   -- survives a later rename of the register row
  change_type        TEXT        NOT NULL CHECK (change_type IN (
                       'release', 'advisory', 'staleness', 'discontinuity',
                       'policy_change', 'pricing_change', 'regulatory_change',
                       'corporate_event', 'incident', 'mention', 'other'
                     )),
  title              TEXT        NOT NULL,   -- payload-derived, never LLM-written
  summary            TEXT,                   -- narrator output; NULL until enrichment
  narration_withheld_at TIMESTAMPTZ,         -- lint withheld the summary; the sweep skips it (20270101090000)
  payload            JSONB       NOT NULL DEFAULT '{}'::jsonb,  -- the narration contract's only source
  dedup_key          TEXT        NOT NULL,
  materiality        INT         CHECK (materiality IS NULL OR (materiality >= 0 AND materiality <= 100)),
  severity           TEXT        CHECK (severity IS NULL OR severity IN ('info','low','medium','high','critical')),
  compliance_class   TEXT        CHECK (compliance_class IS NULL OR compliance_class IN (
                       'neutral', 'valuation_adjacent', 'advice_adjacent', 'solvency_adjacent'
                     )),
  compliance_notes   TEXT,
  status             TEXT        NOT NULL DEFAULT 'new'
                       CHECK (status IN ('new','acknowledged','actioned','dismissed','archived')),
  pinned             BOOLEAN     NOT NULL DEFAULT FALSE,
  client_relevant    BOOLEAN     NOT NULL DEFAULT FALSE,  -- gated on compliance_class = 'neutral'
  curator_note       TEXT,
  occurred_at        TIMESTAMPTZ,
  detected_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  external_url       TEXT,
  source             TEXT        NOT NULL DEFAULT 'ecosystem_workflow',
  acknowledged_by    UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  acknowledged_at    TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- UNIQUE (watch_id, dedup_key) as uq_changes_dedup — the idempotency guard.
-- Indexes: idx_changes_product, idx_changes_advisor, idx_changes_status,
-- idx_changes_type, idx_changes_detected (detected_at DESC),
-- idx_changes_client WHERE client_relevant, idx_changes_unenriched WHERE summary IS NULL
-- AND narration_withheld_at IS NULL.

-- Triggers: ecosystem_watches_updated_at, ecosystem_changes_updated_at (update_updated_at).
-- RLS: "<table>_all" FOR ALL to authenticated + service_role on both tables.
-- Views: v_ecosystem_feed (live changes + entity context, pinned then most
--   material; excludes dismissed/archived) and v_ecosystem_watch_health
--   (enabled watches, failing/degraded first, never-checked before stale).


-- ============================================================
-- REPORT INGESTION (migration: 20260803000000_add_report_watch)
-- ============================================================
-- A fifth news_sources type, 'report_watch', for publishers who put a PDF on a
-- marketing page and expect a human to notice (River, Fidelity, ARK, Bitwise,
-- ASIC/AUSTRAC). Discovery finds URLs, acquisition stores the artefact
-- immutably, extraction produces markdown, and the result is surfaced through
-- the EXISTING news_items feed so Rex scores it with the rubric he already has.
-- Spec: docs/features/html-pdf-monitoring/html-pdf-monitoring.md
-- Engine: apps/agents/src/lib/reportWatch/

-- news_sources gains (all defaulted, so existing rows are unaffected):
--   detection_strategies TEXT[] '{}'  — ordered; first strategy with candidates wins
--   detection_config JSONB '{}'       — per-strategy settings (ReportDetectionConfig)
--   detection_last_success_at TIMESTAMPTZ, detection_consecutive_empty INT 0
--   redistribution_default TEXT 'internal_only' CHECK internal_only|quotable|client_shareable
--   licence_notes TEXT
--   ocr_enabled BOOLEAN false, ocr_page_limit INT 40   — the cost-bearing controls
--   crawl_delay_seconds INT 5, max_candidates_per_run INT 25
-- source_type CHECK widened to include 'report_watch'; news_sources_feed_required
-- gains an OR branch for it (its URLs live in detection_config, not feed_url).
-- From 20261006010000: research_company_id → research_companies. A bound source
-- registers its finds in research_documents instead of acquiring them; CHECK
-- news_sources_research_binding makes it EDGAR only, and EDGAR only bound.
-- report_candidates admits discovery_method 'edgar' and status 'registered',
-- and gains research_document_id → research_documents.

-- Every URL discovery has ever surfaced, INCLUDING rejections — without a memory
-- of what was rejected, every run re-evaluates the same sitemap rubbish.
CREATE TABLE report_candidates (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id         UUID        NOT NULL REFERENCES news_sources(id) ON DELETE CASCADE,
  url               TEXT        NOT NULL,   -- normalised (see lib/reportWatch/normalize.ts)
  url_hash          TEXT        NOT NULL,   -- sha256(url); UNIQUE with source_id
  raw_url           TEXT        NOT NULL,
  discovery_method  TEXT        NOT NULL CHECK (discovery_method IN
                      ('rss','sitemap','index_page','manual','email_attachment')),
  title_hint        TEXT,
  published_at_hint DATE,                   -- scraped date — not authoritative
  status            TEXT        NOT NULL DEFAULT 'new' CHECK (status IN
                      ('new','queued','fetching','acquired','skipped','failed','duplicate')),
  skip_reason       TEXT        CHECK (skip_reason IS NULL OR skip_reason IN
                      ('filter_mismatch','wrong_content_type','too_large',
                       'robots_disallowed','already_acquired','manual_reject')),
  http_status       INT,
  etag              TEXT,                   -- from HEAD, for conditional GET
  last_modified     TEXT,
  content_type      TEXT,
  content_length    BIGINT,                 -- checked against the size cap pre-download
  attempts          INT         NOT NULL DEFAULT 0,   -- 3 failures → status 'failed'
  last_attempt_at   TIMESTAMPTZ,
  last_error        TEXT,
  report_id         UUID        REFERENCES reports(id) ON DELETE SET NULL,
  first_seen_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),  -- a URL disappearing is a signal
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The acquired artefact. One row per distinct piece of CONTENT, not per URL:
-- publishers re-upload the same PDF at new paths and CDN-bust filenames (caught
-- by UNIQUE content_hash), and occasionally revise in place (same URL, new hash
-- → a new row via revision_of_report_id, superseded_at stamped on the
-- predecessor). Both rows are kept — deleting the version BTS actually read
-- would defeat the point of storing it.
CREATE TABLE reports (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id             UUID        REFERENCES news_sources(id) ON DELETE SET NULL,
  candidate_id          UUID        REFERENCES report_candidates(id) ON DELETE SET NULL,
  news_item_id          UUID        REFERENCES news_items(id) ON DELETE SET NULL,
  title                 TEXT        NOT NULL,  -- PDF meta → first heading → title_hint → filename
  publisher             TEXT,
  report_type           TEXT        NOT NULL DEFAULT 'other' CHECK (report_type IN
                          ('quarterly','annual','research_note','whitepaper',
                           'market_update','regulatory','survey','other')),
  published_at          DATE,
  published_at_source   TEXT        CHECK (published_at_source IS NULL OR published_at_source IN
                          ('pdf_metadata','scraped','http_last_modified')),
  source_url            TEXT        NOT NULL,
  canonical_url         TEXT,
  file_format           TEXT        NOT NULL CHECK (file_format IN ('pdf','html')),
  storage_path          TEXT,                  -- immutable original in the private `reports` bucket
  file_name             TEXT,
  file_size_bytes       BIGINT,
  content_hash          TEXT        NOT NULL,  -- sha256 of raw bytes — the identity key
  page_count            INT,                   -- NULL for HTML
  word_count            INT,
  body                  TEXT,                  -- full extracted markdown (Rex scores the whole doc)
  extraction_method     TEXT        CHECK (extraction_method IS NULL OR extraction_method IN
                          ('pdf_text_layer','ocr','html_jina','manual')),
  extraction_quality    TEXT        CHECK (extraction_quality IS NULL OR extraction_quality IN
                          ('good','partial','failed')),
  extraction_metrics    JSONB       NOT NULL DEFAULT '{}'::jsonb,
  ocr_used              BOOLEAN     NOT NULL DEFAULT FALSE,
  revision_of_report_id UUID        REFERENCES reports(id) ON DELETE SET NULL,
  superseded_at         TIMESTAMPTZ,
  redistribution        TEXT        NOT NULL DEFAULT 'internal_only'
                          CHECK (redistribution IN ('internal_only','quotable','client_shareable')),
  licence_notes         TEXT,
  curator_note          TEXT,                  -- why this matters, in a human's words
  tags                  TEXT[]      NOT NULL DEFAULT '{}',
  status                TEXT        NOT NULL DEFAULT 'ingesting' CHECK (status IN
                          ('ingesting','ingested','needs_review','archived')),
  created_by            UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Page-anchored so a retrieved passage can cite where it came from. Publish
-- wall: rows are written only when extraction_quality is 'good' or 'partial' —
-- indexing garbage is worse than indexing nothing, because garbage retrieves.
CREATE TABLE report_segments (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id     UUID        NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  segment_index INT         NOT NULL,
  page_number   INT,                          -- NULL for HTML
  heading_path  TEXT,                         -- 'Outlook > Mining economics'
  content       TEXT        NOT NULL,
  token_count   INT,
  embedding     VECTOR(1536),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- news_items gains report_id UUID REFERENCES reports(id) ON DELETE SET NULL.
-- NULL for every other item type; the rubric, feed query, archive and detail
-- page all continue to treat items agnostically.

-- Indexes: UNIQUE idx_report_candidates_url (source_id, url_hash);
--   idx_report_candidates_{status,source,seen};
--   UNIQUE idx_reports_content_hash; idx_reports_{source,published,status,news_item};
--   idx_report_segments_report; idx_report_segments_embedding HNSW (vector_cosine_ops);
--   idx_news_items_report.
-- Triggers: report_candidates_updated_at, reports_updated_at (update_updated_at).
-- RLS: "<table>_all" FOR ALL to authenticated + service_role on all three tables.
--
-- Views:
--   v_report_watch_health — the silent-scraper-failure surface (a scraper
--     returning nothing looks exactly like a publisher that has not published).
--     Counts come from scalar subqueries, not joins: LEFT JOINing both
--     report_candidates and reports to the same source multiplies the counts.
--   v_recent_reports — browse surface; hides archived and superseded rows.
--
-- RPC: search_segments(query_embedding, source_types TEXT[], match_count) —
--   one retrieval surface over report_segments AND the previously-orphaned
--   transcript_segments. Unions two separately-ORDER BY/LIMIT-ed subqueries so
--   both HNSW indexes are used, then merges. Every row carries `redistribution`
--   (NULL for transcripts) so a licence restriction is never lost between
--   retrieval and drafting.
--
-- Storage: bucket 'reports', PRIVATE, 50MB cap. Access via short-lived signed
--   URLs minted server-side — never a public URL in rendered HTML.


-- ============================================================
-- CORPORATE HOLDINGS (migration: 20260904000000_add_corporate_holdings)
-- ============================================================
-- The corporate research register: companies holding bitcoin on their balance
-- sheet, written for Australian CFOs. It states what was disclosed and where it
-- came from, and never what it was worth.
-- Spec: docs/features/corporate-holdings/corporate-research-spec.md
-- Acceptance: supabase/tests/corporate_holdings_acceptance.sql
--
-- Three rules are enforced by the schema rather than by convention:
--   1. No basis, no comparison. holding_bases.comparable decides what may
--      enter an aggregate, and the views apply it.
--   2. Source class is an ingest-time gate — a BEFORE INSERT OR UPDATE trigger
--      on every ledger table, not a validation the writer remembers.
--   3. Ticker is never a key. Resolution runs on legal entity plus
--      registration number; company_former_names and company_listings are the
--      lookup paths.

-- Lookups. Open vocabularies live in tables, not CHECKs, so adding a value is
-- an INSERT: three research records produced four `basis` values, each found
-- empirically, and a fifth is expected.
--   holding_bases(code PK, label, description, comparable BOOLEAN)
--     seeded: direct_spot (comparable), look_through, includes_customer_assets,
--     stated_unreconciled, etf_wrapped (20261001100100; spot ETF units, never a coin count)
--   restricted_metrics(code PK, label, aliases[], reason) — issuer metrics that
--     cannot reach a subscriber even from a primary filing: BTC Yield, BTC Gain,
--     BTC ¥ Gain, effective net acquisition cost, mNAV, BTC per share
--   source_classes(code PK, rank UNIQUE, label, is_audited) — rank is display
--     order only (20261001030000): regulated_disclosure 1, exchange_announcement 2
--     (incl. TDnet, RNS, SEDAR+, filed 8-K items, 6-K), audited_accounts 3 (incl.
--     20-F), filed_financials 4 (10-Q statements and notes), filed_narrative 5
--     (10-K/10-Q Items 1–7, MD&A), furnished_release 6 (was investor_presentation;
--     8-K Ex 99, decks), company_web 7, secondary 8
--   field_source_minimums(field_key PK, rationale, client_fact_class) — the
--     field catalogue. Its min_source_rank threshold was dropped in favour of:
--   field_source_classes(field_key, source_class) PK both — the SET of classes
--     each field accepts. ledger_event and accounting_treatment: regulated,
--     exchange, audited, filed_financials. custody/mandate/covenants: those plus
--     filed_narrative. operating_metric: plus furnished_release. identity: plus
--     company_web. Never secondary.

-- research_companies — slug UNIQUE, legal_name,
--   jurisdiction, primary_archetype and self_described_archetype (kept apart:
--   the divergence is the case study), reporting_standard,
--   functional/presentation currency, tier, expected_disclosure_cadence,
--   market_cap_band + funding_source (the peer-shape matching inputs, columns
--   so the criteria stay visible), curator_notes. Registration
--   numbers live in company_identifiers; the acn/abn/arbn/isin/lei columns were
--   dropped in 20261001120000.
--   From 20261001100000–20261001100200: jurisdiction is nullable, with
--   jurisdiction_basis (stated_in_filing | inferred_from_listing | unknown) and a
--   CHECK that a NULL jurisdiction carries 'unknown'; fiscal_calendar_type
--   (calendar_date | week_based_52_53), financial_year_end for the date case only;
--   reporting_standard admits jgaap; cost_basis_convention (inclusive_of_fees |
--   net_of_fees | unstated); holding_status (active | exited | never_held) with
--   exited_on set exactly when exited; ledger_absence_reason (no_stated_basis |
--   source_class_refused | primary_not_located | filing_system_unreachable |
--   no_holding).
--   From 20261003200000: review_state (draft | internal | retired, default
--   draft), reviewed_by, reviewed_at, and client_summary, the hand-written text
--   a subscriber reads. CHECK client_clearance_needs_review: a cleared record is
--   internal with a non-blank summary. is_published, which review_state
--   replaced, was dropped in 20261003210000.
--   From 20261005100000: content_updated_at, set by the
--   *_content_updated_at trigger only when a column outside the review,
--   clearance and audit columns changes, and changed_since_review, a stored
--   generated column: internal, and content_updated_at later than reviewed_at
--   (or reviewed_at NULL). The same pair is on treasury_events,
--   research_findings and research_company_facts. It flags a reviewed row or
--   record, never demotes it; v_research_review_queue lists both.
--   From 20261006000000: research_summary_drafts(company_id PK, body,
--   drafted_at, ingest_run_id, facts_as_of), team-only. The draft researchIngest
--   writes for a person to edit; never a column here, because a subscriber can
--   read a cleared row and RLS is per row. Its trigger refusing clearance on an
--   unedited draft was dropped in 20261225100000.
-- company_identifiers(company_id, scheme, value, valid_from, valid_to, note)
--   UNIQUE (scheme, value) — entity resolution runs here, and a registration
--   number names one company. Open scheme vocabulary: a company can hold two CIKs.
-- company_former_names(company_id, name, used_from, used_to) — a table, not
--   JSONB, because it is a lookup path during ingest.
-- company_listings(company_id, venue, ticker, listing_type, filing_entity,
--   listed_from, listed_to) — listing_type gates regional-register membership
--   rather than annotating it; a cdi_foreign_exempt quotation is exempt from
--   most listing rules. security_class (common | preferred | depositary_interest |
--   cdi | other) says what the line is: Strategy has five primary Nasdaq lines.

-- research_documents — every fact traces here by a NOT NULL FK. document_type,
--   source_class → source_classes, announcement_id (resolves to the PDF URL),
--   content_sha256 UNIQUE WHERE NOT NULL for re-fetch dedupe, and
--   retrieval_error: a failed fetch is recorded, never discarded.
--   resolution_status (resolved | no_url | unfetchable | fetch_failed) separates
--   a document never attempted from one that failed; the ingest maintains it.
--   From 20261006010000: UNIQUE (company_id, venue, announcement_id) WHERE
--   announcement_id IS NOT NULL — one registration per filing, since EDGAR
--   discovery registers rows here as well as the hand-curation pass.
-- document_chunks(document_id, chunk_index, page_from/to, content,
--   embedding VECTOR(1536), HNSW vector_cosine_ops) — whole-document chunks,
--   never section-keyed.
-- research_document_sections(document_id, filing_item, source_class, is_filed,
--   notes) UNIQUE (document_id, filing_item) — a filing is not uniform inside
--   itself (8-K Item 8.01 is filed, its Exhibit 99.1 furnished), so a claim may
--   cite a section and is gated on the section's class. Facts, events and
--   snapshots carry a nullable source_section_id; NULL means the whole document.

-- treasury_events — event_type, asset_class (not bitcoin-only), event_date,
--   quantity, consideration_native + native_currency + fees_included,
--   headline/detail, basis → holding_bases, source_document_id NOT NULL, and
--   natural_key with UNIQUE (company_id, natural_key) for idempotent re-ingest.
-- treasury_holdings_snapshots — same shape plus instrument_type,
--   look_through_btc_equivalent, is_related_party_vehicle,
--   includes_customer_assets, and encumbered_quantity + encumbrance_counterparty
--   + encumbrance_obligation (≤ quantity; an encumbrance names what it secures).
--   basis is NOT NULL here, unlike on events: a
--   holdings row without a basis is the bug rule 1 exists to prevent, while an
--   event with no quantity legitimately has no basis to state.
-- fx_rates(rate_date, base_currency, quote_currency, rate, source) — AUD is
--   computed in a view, never stored on the event.

-- jurisdiction_notes — keyed on standard, venue and listing type, never on
--   company. Seeded with aasb_138_revaluation, us_gaap_asc_350_60 and
--   asx_lr_12_3, all is_published = FALSE: v1 is internal only.
-- research_classifications(subject_table, subject_id, field_key,
--   classification, reason, approved_by/at) — Lex classifies per field, not
--   per record.
-- research_findings — the corporate-research findings, separate from the
--   market-report findings engine (finding_metric_config et al), which is keyed
--   on metric series and has no subject columns. is_absence + subject carry
--   structural absence, which is a stated fact rather than an empty panel;
--   materiality is nullable because the deterministic payload commits before
--   any narration runs. finding_type admits tracker_divergence.
-- secondary_claims(company_id, source_name, source_url, claimed_quantity,
--   claimed_as_of, observed_at, note) UNIQUE (company_id, source_name,
--   observed_at) — tracker figures, recorded as evidence of divergence and never
--   as a source.

-- research_company_facts — the qualitative fields (custody, mandate,
--   accounting_treatment, covenants, operating_metric), each with the document
--   that establishes it. A table rather than columns because every one of them
--   is gated per fact, and because the same field can be CLAIMED by two
--   documents that disagree. The losing claim is stored with is_superseded and
--   superseded_by rather than deleted: a marketing page claiming self-custody
--   against an offer document naming a third-party custodian is the finding,
--   not a data-quality problem to resolve silently.

-- Triggers: assert_source_accepted(doc_id, section_id, field) is the shared
--   assertion: the cited section's class (else the document's) must be in
--   field_source_classes for the field, and the section must belong to the
--   document.
--   enforce_source_minimum() passes TG_ARGV[0] and is attached to
--   treasury_events and treasury_holdings_snapshots for 'ledger_event';
--   enforce_source_minimum_for_row() reads NEW.field_key and is attached to
--   research_company_facts, skipped WHEN is_superseded (a superseded claim is
--   evidence of the gate working and has to be storable).

-- RPC: commit_research_ingest(payload JSONB) — the ingest workflow's persist
--   step, in one transaction. Upserts events, snapshots, findings and
--   classifications on their natural keys; a classification names its event by
--   natural key because the workflow cannot know an id the same call is
--   inserting. Returns inserted/updated counts per collection.

-- Views:
--   v_research_ledger — the ledger with computed consideration_aud (NULL, not
--     wrong, when no FX rate exists for the day), the rate that made it, full
--     provenance, and COALESCE(classification, 'internal') so an unreviewed
--     field never defaults to publishable.
--   v_company_position — the latest snapshot per company with basis_comparable
--     joined on. Nothing here sums: a caller wanting a total has to say which
--     rows it accepted.
--   v_research_freshness — staleness against the issuer's own cadence
--     (monthly 45d, quarterly 135d, episodic 240d), so the quiet-day path does
--     not report silence where silence is normal.
--   v_research_absences — absences with their citation. An empty covenant
--     panel and a company with no debt look identical on screen.
--   v_company_facts — the qualitative panel, with the losing claim attached to
--     the fact that beat it. conflicting_* is non-null exactly where two
--     documents disagreed.
--   v_research_publishable — the only view a client-facing surface may read.
--     Both gates: the company is reviewed (review_state = 'internal') AND the
--     field is publishable.

-- Seed: 20260904010000_seed_locate_technologies.sql hand-enters the first real
--   record from its discovery dossier. is_published FALSE, nothing approved.

-- RLS: "<table>_all" FOR ALL to authenticated + service_role on all fifteen
--   tables. A client-facing surface is a NEW, NARROWER policy over
--   v_research_publishable — never a loosening of these.


-- ============================================================
-- CONTENT INBOX: story link + stage counts (20261202100000)
-- ============================================================

-- The news story a draft was written from. Charlie drafts in pairs (LinkedIn +
-- X) from one story; the /content inbox groups drafts into stories on this.
-- Backfilled from agent_activity (social_post_drafted → proposed_actions[0].story_id).
ALTER TABLE content_items
  ADD COLUMN IF NOT EXISTS news_item_id UUID NULL REFERENCES news_items(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_content_items_news_item_id
  ON content_items(news_item_id) WHERE news_item_id IS NOT NULL;

-- content_status_counts() → (status, count): one grouped read for the inbox's
-- stage tabs. SECURITY INVOKER, revoked from anon.
