-- Global tenant registry lives in the legacy database partition and
-- contains identifiers only; all business and runtime data stays in tenant DBs.
CREATE TABLE IF NOT EXISTS tenant_registry (
  tenant_id   TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- database/schema.sql
-- Applied idempotently on every boot via migrate() in database/index.js.

CREATE TABLE IF NOT EXISTS tasks (
  id                TEXT PRIMARY KEY,
  tenant_id         TEXT NOT NULL DEFAULT 'legacy',
  name              TEXT NOT NULL,
  goal              TEXT NOT NULL,
  cron_expression   TEXT,
  timezone          TEXT,
  status            TEXT NOT NULL DEFAULT 'idle',
  last_status       TEXT,
  last_run_at       TEXT,
  next_run_at       TEXT,
  error_message     TEXT,
  metadata_json     TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tasks_next_run ON tasks (next_run_at);
CREATE INDEX IF NOT EXISTS idx_tasks_tenant_next_run ON tasks (tenant_id, next_run_at);

CREATE TABLE IF NOT EXISTS runs (
  id             TEXT PRIMARY KEY,
  task_id        TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'running',
  started_at     TEXT NOT NULL,
  finished_at    TEXT,
  steps_total    INTEGER DEFAULT 0,
  steps_done     INTEGER DEFAULT 0,
  retries        INTEGER DEFAULT 0,
  result_json    TEXT,
  error_message  TEXT,
  FOREIGN KEY (task_id) REFERENCES tasks (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_runs_task ON runs (task_id);
CREATE INDEX IF NOT EXISTS idx_runs_started ON runs (started_at);

CREATE TABLE IF NOT EXISTS steps (
  id                TEXT PRIMARY KEY,
  run_id            TEXT NOT NULL,
  seq               INTEGER NOT NULL,
  tool              TEXT NOT NULL,
  args_json         TEXT,
  reasoning         TEXT,
  status            TEXT NOT NULL DEFAULT 'pending',
  observation_json  TEXT,
  error_message     TEXT,
  started_at        TEXT,
  finished_at       TEXT,
  FOREIGN KEY (run_id) REFERENCES runs (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_steps_run ON steps (run_id);

CREATE TABLE IF NOT EXISTS errors (
  id            TEXT PRIMARY KEY,
  run_id        TEXT,
  step_id       TEXT,
  level         TEXT NOT NULL,
  message       TEXT NOT NULL,
  stack         TEXT,
  context_json  TEXT,
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_errors_created ON errors (created_at);

CREATE TABLE IF NOT EXISTS kv_store (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id             TEXT PRIMARY KEY,
  domain         TEXT NOT NULL,
  label          TEXT NOT NULL DEFAULT 'default',
  metadata_json  TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  UNIQUE(domain, label)
);

CREATE TABLE IF NOT EXISTS notifications_log (
  id             TEXT PRIMARY KEY,
  level          TEXT NOT NULL,
  subject        TEXT NOT NULL,
  body           TEXT,
  channel        TEXT NOT NULL,
  ok             INTEGER NOT NULL DEFAULT 1,
  error_message  TEXT,
  created_at     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications_log (created_at);

CREATE TABLE IF NOT EXISTS website_samples (
  id                TEXT PRIMARY KEY,
  task_id           TEXT,
  run_id            TEXT,
  prospect_name     TEXT,
  status            TEXT NOT NULL DEFAULT 'SPECULATIVE_SAMPLE',
  business_type     TEXT,
  location          TEXT,
  website_goal      TEXT,
  style             TEXT,
  files_json        TEXT,
  preview_path      TEXT,
  created_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_website_samples_created ON website_samples (created_at);
CREATE INDEX IF NOT EXISTS idx_website_samples_task ON website_samples (task_id);

CREATE TABLE IF NOT EXISTS prospects (
  id                TEXT PRIMARY KEY,
  task_id           TEXT,
  run_id            TEXT,
  business_name     TEXT,
  website_url       TEXT,
  location          TEXT,
  contact_email     TEXT,
  contact_phone     TEXT,
  social_profiles_json TEXT,
  service_gaps_json TEXT,
  source_url        TEXT,
  notes             TEXT,
  status            TEXT NOT NULL DEFAULT 'NEW',
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_prospects_created ON prospects (created_at);
CREATE INDEX IF NOT EXISTS idx_prospects_status ON prospects (status);
CREATE INDEX IF NOT EXISTS idx_prospects_task ON prospects (task_id);

CREATE TABLE IF NOT EXISTS opportunities (
  id                      TEXT PRIMARY KEY,
  prospect_id             TEXT NOT NULL,
  task_id                 TEXT,
  run_id                  TEXT,
  score                   INTEGER NOT NULL,
  priority                TEXT NOT NULL,
  opportunity_type        TEXT,
  summary                 TEXT,
  identified_problems_json    TEXT,
  recommended_services_json   TEXT,
  recommended_actions_json    TEXT,
  recommended_sample_type TEXT,
  recommended_sample_reason TEXT,
  estimated_value         TEXT,
  confidence              TEXT,
  status                  TEXT NOT NULL DEFAULT 'NEW',
  created_at              TEXT NOT NULL,
  updated_at              TEXT NOT NULL,
  FOREIGN KEY (prospect_id) REFERENCES prospects(id)
);

CREATE INDEX IF NOT EXISTS idx_opportunities_prospect ON opportunities (prospect_id);
CREATE INDEX IF NOT EXISTS idx_opportunities_status ON opportunities (status);
CREATE INDEX IF NOT EXISTS idx_opportunities_score ON opportunities (score);
CREATE INDEX IF NOT EXISTS idx_opportunities_priority ON opportunities (priority);

CREATE TABLE IF NOT EXISTS samples (
  id                TEXT PRIMARY KEY,
  prospect_id       TEXT NOT NULL,
  opportunity_id    TEXT NOT NULL,
  task_id           TEXT,
  run_id            TEXT,
  sample_type       TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'DRAFT',
  content_kind      TEXT NOT NULL,
  website_sample_id TEXT,
  concept_content_json TEXT,
  preview_path      TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  FOREIGN KEY (prospect_id) REFERENCES prospects(id),
  FOREIGN KEY (opportunity_id) REFERENCES opportunities(id),
  FOREIGN KEY (website_sample_id) REFERENCES website_samples(id)
);

CREATE INDEX IF NOT EXISTS idx_samples_opportunity ON samples (opportunity_id);
CREATE INDEX IF NOT EXISTS idx_samples_prospect ON samples (prospect_id);
CREATE INDEX IF NOT EXISTS idx_samples_status ON samples (status);
CREATE INDEX IF NOT EXISTS idx_samples_content_kind ON samples (content_kind);

CREATE TABLE IF NOT EXISTS proposals (
  id                      TEXT PRIMARY KEY,
  prospect_id             TEXT NOT NULL,
  opportunity_id          TEXT NOT NULL,
  sample_id               TEXT,
  task_id                 TEXT,
  run_id                  TEXT,
  status                  TEXT NOT NULL DEFAULT 'DRAFT',
  pitch                   TEXT,
  service_recommendation  TEXT,
  value_proposition       TEXT,
  suggested_package       TEXT,
  call_to_action          TEXT,
  assumptions_json        TEXT,
  created_at              TEXT NOT NULL,
  updated_at              TEXT NOT NULL,
  FOREIGN KEY (prospect_id) REFERENCES prospects(id),
  FOREIGN KEY (opportunity_id) REFERENCES opportunities(id),
  FOREIGN KEY (sample_id) REFERENCES samples(id)
);

CREATE INDEX IF NOT EXISTS idx_proposals_opportunity ON proposals (opportunity_id);
CREATE INDEX IF NOT EXISTS idx_proposals_prospect ON proposals (prospect_id);
CREATE INDEX IF NOT EXISTS idx_proposals_status ON proposals (status);

CREATE TABLE IF NOT EXISTS outreach_messages (
  id                TEXT PRIMARY KEY,
  prospect_id       TEXT NOT NULL,
  opportunity_id    TEXT NOT NULL,
  proposal_id       TEXT NOT NULL,
  sample_id         TEXT,
  task_id           TEXT,
  run_id            TEXT,
  channel           TEXT NOT NULL,
  recipient         TEXT NOT NULL,
  subject           TEXT NOT NULL,
  body              TEXT NOT NULL,
  content_hash      TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'DRAFT',
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  FOREIGN KEY (prospect_id) REFERENCES prospects(id),
  FOREIGN KEY (opportunity_id) REFERENCES opportunities(id),
  FOREIGN KEY (proposal_id) REFERENCES proposals(id),
  FOREIGN KEY (sample_id) REFERENCES samples(id)
);

CREATE INDEX IF NOT EXISTS idx_outreach_messages_prospect ON outreach_messages (prospect_id);
CREATE INDEX IF NOT EXISTS idx_outreach_messages_opportunity ON outreach_messages (opportunity_id);
CREATE INDEX IF NOT EXISTS idx_outreach_messages_status ON outreach_messages (status);
CREATE INDEX IF NOT EXISTS idx_outreach_messages_created ON outreach_messages (created_at);

CREATE TABLE IF NOT EXISTS outreach_approvals (
  id                    TEXT PRIMARY KEY,
  outreach_message_id   TEXT NOT NULL,
  decision              TEXT,
  content_hash          TEXT NOT NULL,
  decided_at            TEXT,
  decided_by            TEXT,
  created_at            TEXT NOT NULL,
  FOREIGN KEY (outreach_message_id) REFERENCES outreach_messages(id)
);

CREATE INDEX IF NOT EXISTS idx_outreach_approvals_message ON outreach_approvals (outreach_message_id);

CREATE TABLE IF NOT EXISTS outreach_attempts (
  id                    TEXT PRIMARY KEY,
  outreach_message_id   TEXT NOT NULL,
  idempotency_key       TEXT NOT NULL UNIQUE,
  status                TEXT NOT NULL DEFAULT 'PENDING',
  provider_message_id   TEXT,
  started_at            TEXT,
  finished_at           TEXT,
  error_message         TEXT,
  created_at            TEXT NOT NULL,
  FOREIGN KEY (outreach_message_id) REFERENCES outreach_messages(id)
);

CREATE INDEX IF NOT EXISTS idx_outreach_attempts_message ON outreach_attempts (outreach_message_id);
CREATE INDEX IF NOT EXISTS idx_outreach_attempts_status ON outreach_attempts (status);

CREATE TABLE IF NOT EXISTS operator_audit_log (
  id                TEXT PRIMARY KEY,
  operator_id       TEXT NOT NULL,
  action            TEXT NOT NULL,
  tool_name         TEXT,
  request_id        TEXT,
  idempotency_key   TEXT,
  target            TEXT,
  status            TEXT NOT NULL,
  details           TEXT,
  created_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_operator_audit_created ON operator_audit_log (created_at);
CREATE INDEX IF NOT EXISTS idx_operator_audit_tool ON operator_audit_log (tool_name);

CREATE TABLE IF NOT EXISTS control_idempotency (
  id                TEXT PRIMARY KEY,
  tenant_id         TEXT NOT NULL DEFAULT 'legacy',
  idempotency_key   TEXT NOT NULL,
  operator_id       TEXT NOT NULL,
  tool_name         TEXT NOT NULL,
  request_hash      TEXT NOT NULL,
  status            TEXT NOT NULL,
  result            TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_control_idempotency_tool ON control_idempotency (tool_name);
CREATE INDEX IF NOT EXISTS idx_control_idempotency_tenant ON control_idempotency (tenant_id, idempotency_key);

CREATE TABLE IF NOT EXISTS repair_sessions (
  id                TEXT PRIMARY KEY,
  task_id           TEXT,
  initial_run_id    TEXT,
  current_run_id    TEXT,
  attempt_count     INTEGER NOT NULL DEFAULT 0,
  max_attempts      INTEGER NOT NULL DEFAULT 3,
  state             TEXT NOT NULL DEFAULT 'STARTED',
  failure_reason    TEXT,
  diagnosis         TEXT,
  branch_name       TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_repair_sessions_task ON repair_sessions (task_id);
CREATE INDEX IF NOT EXISTS idx_repair_sessions_state ON repair_sessions (state);

-- Phase 6 CRM — companies, contacts, conversations, inbound messages

CREATE TABLE IF NOT EXISTS companies (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  website           TEXT,
  domain            TEXT,
  industry          TEXT,
  location          TEXT,
  notes             TEXT,
  metadata_json     TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_companies_domain ON companies (domain);
CREATE INDEX IF NOT EXISTS idx_companies_name ON companies (name);

CREATE TABLE IF NOT EXISTS contacts (
  id                TEXT PRIMARY KEY,
  company_id        TEXT,
  prospect_id       TEXT,
  name              TEXT,
  email             TEXT,
  phone             TEXT,
  role              TEXT,
  external_id       TEXT,
  metadata_json     TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (prospect_id) REFERENCES prospects(id)
);

CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts (email);
CREATE INDEX IF NOT EXISTS idx_contacts_company ON contacts (company_id);
CREATE INDEX IF NOT EXISTS idx_contacts_prospect ON contacts (prospect_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_external_id ON contacts (external_id) WHERE external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS conversations (
  id                  TEXT PRIMARY KEY,
  company_id          TEXT,
  contact_id          TEXT,
  prospect_id         TEXT,
  channel             TEXT NOT NULL,
  external_thread_id  TEXT,
  status              TEXT NOT NULL DEFAULT 'OPEN',
  subject             TEXT,
  summary             TEXT,
  last_message_at     TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (contact_id) REFERENCES contacts(id),
  FOREIGN KEY (prospect_id) REFERENCES prospects(id)
);

CREATE INDEX IF NOT EXISTS idx_conversations_contact ON conversations (contact_id);
CREATE INDEX IF NOT EXISTS idx_conversations_company ON conversations (company_id);
CREATE INDEX IF NOT EXISTS idx_conversations_prospect ON conversations (prospect_id);
CREATE INDEX IF NOT EXISTS idx_conversations_status ON conversations (status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_external_thread
  ON conversations (channel, external_thread_id)
  WHERE external_thread_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS inbound_messages (
  id                    TEXT PRIMARY KEY,
  conversation_id       TEXT NOT NULL,
  company_id            TEXT,
  contact_id            TEXT,
  prospect_id           TEXT,
  provider              TEXT NOT NULL,
  external_message_id   TEXT,
  direction             TEXT NOT NULL DEFAULT 'inbound',
  sender                TEXT,
  recipient             TEXT,
  subject               TEXT,
  body                  TEXT,
  received_at           TEXT NOT NULL,
  intent                TEXT,
  classification        TEXT,
  extracted_data_json   TEXT,
  raw_metadata_json     TEXT,
  created_at            TEXT NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id),
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (contact_id) REFERENCES contacts(id),
  FOREIGN KEY (prospect_id) REFERENCES prospects(id)
);

CREATE INDEX IF NOT EXISTS idx_inbound_messages_conversation ON inbound_messages (conversation_id);
CREATE INDEX IF NOT EXISTS idx_inbound_messages_contact ON inbound_messages (contact_id);
CREATE INDEX IF NOT EXISTS idx_inbound_messages_prospect ON inbound_messages (prospect_id);
CREATE INDEX IF NOT EXISTS idx_inbound_messages_received ON inbound_messages (received_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_inbound_messages_provider_external
  ON inbound_messages (provider, external_message_id)
  WHERE external_message_id IS NOT NULL;


-- Phase 6 CRM Prompt 2 — client memory + conversation intelligence

CREATE TABLE IF NOT EXISTS client_memory (
  id                TEXT PRIMARY KEY,
  company_id        TEXT,
  contact_id        TEXT,
  prospect_id       TEXT,
  key               TEXT NOT NULL,
  value             TEXT NOT NULL,
  confidence        TEXT NOT NULL DEFAULT 'INFERRED',
  source            TEXT NOT NULL,
  source_message_id TEXT,
  notes             TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  expires_at        TEXT,
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (contact_id) REFERENCES contacts(id),
  FOREIGN KEY (prospect_id) REFERENCES prospects(id)
);

CREATE INDEX IF NOT EXISTS idx_client_memory_company ON client_memory (company_id);
CREATE INDEX IF NOT EXISTS idx_client_memory_contact ON client_memory (contact_id);
CREATE INDEX IF NOT EXISTS idx_client_memory_prospect ON client_memory (prospect_id);
CREATE INDEX IF NOT EXISTS idx_client_memory_key ON client_memory (key);

CREATE TABLE IF NOT EXISTS conversation_insights (
  conversation_id       TEXT PRIMARY KEY,
  message_count         INTEGER NOT NULL DEFAULT 0,
  latest_message_id     TEXT,
  current_intent        TEXT,
  current_classification TEXT,
  summary               TEXT,
  facts_json            TEXT,
  requested_service     TEXT,
  requested_deliverables TEXT,
  deadline              TEXT,
  budget                TEXT,
  unresolved_questions_json TEXT,
  next_action           TEXT,
  next_action_reason    TEXT,
  updated_at            TEXT NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id)
);


-- Phase 7 — Billing, Payments & Project Execution

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY, invoice_number TEXT NOT NULL UNIQUE, client_id TEXT, company_id TEXT, contact_id TEXT,
  prospect_id TEXT, opportunity_id TEXT, proposal_id TEXT, task_id TEXT, run_id TEXT,
  currency TEXT NOT NULL DEFAULT 'USD', subtotal REAL NOT NULL DEFAULT 0, tax REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'DRAFT', issue_date TEXT, due_date TEXT,
  description TEXT, line_items_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices (status);
CREATE TABLE IF NOT EXISTS invoice_sequences (year INTEGER PRIMARY KEY, last_seq INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL, client_id TEXT, company_id TEXT, provider TEXT NOT NULL,
  provider_payment_id TEXT, provider_transaction_id TEXT, amount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'CREATED', payment_method TEXT, idempotency_key TEXT, verified_at TEXT,
  metadata_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idempotency ON payments (idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_txn ON payments (provider, provider_transaction_id) WHERE provider_transaction_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id TEXT PRIMARY KEY, provider TEXT NOT NULL, event_id TEXT NOT NULL, event_type TEXT, payment_id TEXT,
  payload_hash TEXT, processed INTEGER NOT NULL DEFAULT 0, processed_at TEXT, created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_webhook_provider_event ON payment_webhook_events (provider, event_id);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, client_id TEXT, company_id TEXT, contact_id TEXT, prospect_id TEXT, opportunity_id TEXT,
  proposal_id TEXT, invoice_id TEXT, payment_id TEXT, status TEXT NOT NULL DEFAULT 'NOT_STARTED',
  project_type TEXT, scope TEXT, deliverables_json TEXT, deadline TEXT, assigned_task TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects (status);
CREATE TABLE IF NOT EXISTS billing_records (
  id TEXT PRIMARY KEY, invoice_id TEXT, payment_id TEXT, company_id TEXT, record_type TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'USD', description TEXT, created_at TEXT NOT NULL
);

-- Phase 7 BI — Business Relationship & Intelligence Engine

CREATE TABLE IF NOT EXISTS relationship_states (
  id                TEXT PRIMARY KEY,
  company_id        TEXT,
  contact_id        TEXT,
  prospect_id       TEXT,
  state             TEXT NOT NULL DEFAULT 'NEW',
  previous_state    TEXT,
  reason            TEXT,
  source            TEXT NOT NULL DEFAULT 'system',
  confidence        TEXT NOT NULL DEFAULT 'CONFIRMED_BY_SYSTEM',
  metadata_json     TEXT,
  computed_at       TEXT NOT NULL,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (contact_id) REFERENCES contacts(id),
  FOREIGN KEY (prospect_id) REFERENCES prospects(id)
);

CREATE INDEX IF NOT EXISTS idx_relationship_states_company ON relationship_states (company_id);
CREATE INDEX IF NOT EXISTS idx_relationship_states_contact ON relationship_states (contact_id);
CREATE INDEX IF NOT EXISTS idx_relationship_states_prospect ON relationship_states (prospect_id);
CREATE INDEX IF NOT EXISTS idx_relationship_states_state ON relationship_states (state);
CREATE INDEX IF NOT EXISTS idx_relationship_states_updated ON relationship_states (updated_at);

CREATE TABLE IF NOT EXISTS client_timeline_events (
  id                TEXT PRIMARY KEY,
  company_id        TEXT,
  contact_id        TEXT,
  prospect_id       TEXT,
  opportunity_id    TEXT,
  project_id        TEXT,
  invoice_id        TEXT,
  payment_id        TEXT,
  conversation_id   TEXT,
  event_type        TEXT NOT NULL,
  title             TEXT NOT NULL,
  summary           TEXT,
  actor             TEXT,
  source            TEXT NOT NULL DEFAULT 'system',
  confidence        TEXT NOT NULL DEFAULT 'CONFIRMED_BY_SYSTEM',
  amount            REAL,
  currency          TEXT,
  metadata_json     TEXT,
  occurred_at       TEXT NOT NULL,
  created_at        TEXT NOT NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (contact_id) REFERENCES contacts(id),
  FOREIGN KEY (prospect_id) REFERENCES prospects(id)
);

CREATE INDEX IF NOT EXISTS idx_timeline_company ON client_timeline_events (company_id);
CREATE INDEX IF NOT EXISTS idx_timeline_contact ON client_timeline_events (contact_id);
CREATE INDEX IF NOT EXISTS idx_timeline_prospect ON client_timeline_events (prospect_id);
CREATE INDEX IF NOT EXISTS idx_timeline_type ON client_timeline_events (event_type);
CREATE INDEX IF NOT EXISTS idx_timeline_occurred ON client_timeline_events (occurred_at);

CREATE TABLE IF NOT EXISTS follow_up_recommendations (
  id                TEXT PRIMARY KEY,
  company_id        TEXT,
  contact_id        TEXT,
  prospect_id       TEXT,
  conversation_id   TEXT,
  opportunity_id    TEXT,
  recommendation_type TEXT NOT NULL,
  priority          TEXT NOT NULL DEFAULT 'MEDIUM',
  reason            TEXT NOT NULL,
  suggested_action  TEXT NOT NULL,
  due_at            TEXT,
  status            TEXT NOT NULL DEFAULT 'OPEN',
  external_side_effect INTEGER NOT NULL DEFAULT 0,
  source            TEXT NOT NULL DEFAULT 'system',
  confidence        TEXT NOT NULL DEFAULT 'INFERRED',
  metadata_json     TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  resolved_at       TEXT,
  resolved_by       TEXT,
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (contact_id) REFERENCES contacts(id),
  FOREIGN KEY (prospect_id) REFERENCES prospects(id)
);

CREATE INDEX IF NOT EXISTS idx_followups_status ON follow_up_recommendations (status);
CREATE INDEX IF NOT EXISTS idx_followups_company ON follow_up_recommendations (company_id);
CREATE INDEX IF NOT EXISTS idx_followups_due ON follow_up_recommendations (due_at);
CREATE INDEX IF NOT EXISTS idx_followups_priority ON follow_up_recommendations (priority);

CREATE TABLE IF NOT EXISTS client_revenue_snapshots (
  id                TEXT PRIMARY KEY,
  company_id        TEXT,
  contact_id        TEXT,
  prospect_id       TEXT,
  total_invoiced    REAL NOT NULL DEFAULT 0,
  total_paid        REAL NOT NULL DEFAULT 0,
  total_outstanding REAL NOT NULL DEFAULT 0,
  invoice_count     INTEGER NOT NULL DEFAULT 0,
  payment_count     INTEGER NOT NULL DEFAULT 0,
  project_count     INTEGER NOT NULL DEFAULT 0,
  currency          TEXT NOT NULL DEFAULT 'USD',
  first_revenue_at  TEXT,
  last_revenue_at   TEXT,
  computed_at       TEXT NOT NULL,
  metadata_json     TEXT,
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (contact_id) REFERENCES contacts(id),
  FOREIGN KEY (prospect_id) REFERENCES prospects(id)
);

CREATE INDEX IF NOT EXISTS idx_revenue_company ON client_revenue_snapshots (company_id);
CREATE INDEX IF NOT EXISTS idx_revenue_computed ON client_revenue_snapshots (computed_at);

-- Phase 8 — Commercial quotes, ledger, receipts, reminders, refunds (additive)

CREATE TABLE IF NOT EXISTS quotes (
  id                TEXT PRIMARY KEY,
  company_id        TEXT,
  contact_id        TEXT,
  prospect_id       TEXT,
  opportunity_id    TEXT,
  proposal_id       TEXT,
  quote_number      TEXT NOT NULL UNIQUE,
  currency          TEXT NOT NULL DEFAULT 'KES',
  subtotal          REAL NOT NULL DEFAULT 0,
  tax               REAL NOT NULL DEFAULT 0,
  total             REAL NOT NULL DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'DRAFT',
  line_items_json   TEXT,
  valid_until       TEXT,
  notes             TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes (status);
CREATE INDEX IF NOT EXISTS idx_quotes_company ON quotes (company_id);

CREATE TABLE IF NOT EXISTS quote_sequences (
  year INTEGER PRIMARY KEY,
  last_seq INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS transaction_ledger (
  id                TEXT PRIMARY KEY,
  invoice_id        TEXT,
  payment_id        TEXT,
  quote_id          TEXT,
  receipt_id        TEXT,
  company_id        TEXT,
  entry_type        TEXT NOT NULL,
  direction         TEXT NOT NULL,
  amount            REAL NOT NULL DEFAULT 0,
  currency          TEXT NOT NULL DEFAULT 'KES',
  status            TEXT NOT NULL DEFAULT 'POSTED',
  idempotency_key   TEXT,
  provider          TEXT,
  provider_txn_id   TEXT,
  description       TEXT,
  metadata_json     TEXT,
  created_at        TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_idempotency ON transaction_ledger (idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ledger_payment ON transaction_ledger (payment_id);
CREATE INDEX IF NOT EXISTS idx_ledger_invoice ON transaction_ledger (invoice_id);

CREATE TABLE IF NOT EXISTS receipts (
  id                TEXT PRIMARY KEY,
  invoice_id        TEXT NOT NULL,
  payment_id        TEXT NOT NULL,
  receipt_number    TEXT NOT NULL UNIQUE,
  amount            REAL NOT NULL,
  currency          TEXT NOT NULL,
  issued_at         TEXT NOT NULL,
  verified          INTEGER NOT NULL DEFAULT 0,
  metadata_json     TEXT,
  created_at        TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_payment ON receipts (payment_id);

CREATE TABLE IF NOT EXISTS payment_reminders (
  id                TEXT PRIMARY KEY,
  invoice_id        TEXT NOT NULL,
  company_id        TEXT,
  reminder_type     TEXT NOT NULL,
  due_at            TEXT,
  status            TEXT NOT NULL DEFAULT 'OPEN',
  suggested_action  TEXT NOT NULL,
  external_side_effect INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL,
  resolved_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_reminders_invoice ON payment_reminders (invoice_id);
CREATE INDEX IF NOT EXISTS idx_reminders_status ON payment_reminders (status);

CREATE TABLE IF NOT EXISTS refund_records (
  id                TEXT PRIMARY KEY,
  payment_id        TEXT NOT NULL,
  invoice_id        TEXT,
  amount            REAL NOT NULL,
  currency          TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'REQUESTED',
  reason            TEXT,
  provider_refund_id TEXT,
  approved_by       TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_refunds_payment ON refund_records (payment_id);

-- Phase A1 — controlled client deliveries (approval-gated SMTP outbound)
CREATE TABLE IF NOT EXISTS client_deliveries (
  id                  TEXT PRIMARY KEY,
  message_type        TEXT NOT NULL,
  channel             TEXT NOT NULL DEFAULT 'email',
  status              TEXT NOT NULL DEFAULT 'DRAFT',
  recipient           TEXT NOT NULL,
  subject             TEXT NOT NULL,
  body_text           TEXT NOT NULL,
  body_html           TEXT,
  content_hash        TEXT NOT NULL,
  company_id          TEXT,
  contact_id          TEXT,
  conversation_id     TEXT,
  prospect_id         TEXT,
  opportunity_id      TEXT,
  proposal_id         TEXT,
  quote_id            TEXT,
  invoice_id          TEXT,
  payment_id          TEXT,
  project_id          TEXT,
  payment_url         TEXT,
  artifact_url        TEXT,
  artifact_kind       TEXT,
  correlation_id      TEXT,
  provider_message_id TEXT,
  decided_by          TEXT,
  approved_at         TEXT,
  sent_at             TEXT,
  error_message       TEXT,
  metadata_json       TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_client_deliveries_status ON client_deliveries (status);
CREATE INDEX IF NOT EXISTS idx_client_deliveries_conversation ON client_deliveries (conversation_id);
CREATE INDEX IF NOT EXISTS idx_client_deliveries_company ON client_deliveries (company_id);
CREATE INDEX IF NOT EXISTS idx_client_deliveries_invoice ON client_deliveries (invoice_id);
CREATE INDEX IF NOT EXISTS idx_client_deliveries_created ON client_deliveries (created_at);

CREATE TABLE IF NOT EXISTS client_delivery_attempts (
  id                    TEXT PRIMARY KEY,
  delivery_id           TEXT NOT NULL,
  idempotency_key       TEXT NOT NULL UNIQUE,
  status                TEXT NOT NULL DEFAULT 'PENDING',
  provider_message_id   TEXT,
  started_at            TEXT,
  finished_at           TEXT,
  error_message         TEXT,
  created_at            TEXT NOT NULL,
  FOREIGN KEY (delivery_id) REFERENCES client_deliveries(id)
);
CREATE INDEX IF NOT EXISTS idx_client_delivery_attempts_delivery ON client_delivery_attempts (delivery_id);
CREATE INDEX IF NOT EXISTS idx_client_delivery_attempts_status ON client_delivery_attempts (status);

-- Phase A2.1 — CloudMailin outbound delivery event idempotency/audit
CREATE TABLE IF NOT EXISTS client_delivery_events (
  id                  TEXT PRIMARY KEY,
  delivery_id         TEXT,
  provider            TEXT NOT NULL DEFAULT 'cloudmailin',
  event_key           TEXT NOT NULL UNIQUE,
  event_kind          TEXT NOT NULL,
  provider_message_id TEXT,
  original_message_id TEXT,
  recipient           TEXT,
  occurred_at         TEXT,
  details_json        TEXT,
  created_at          TEXT NOT NULL,
  FOREIGN KEY (delivery_id) REFERENCES client_deliveries(id)
);
CREATE INDEX IF NOT EXISTS idx_client_delivery_events_delivery ON client_delivery_events (delivery_id);
CREATE INDEX IF NOT EXISTS idx_client_delivery_events_provider_message ON client_delivery_events (provider_message_id);


-- Phase 9 — Deep CRM ecosystem + durable autonomous business loops
CREATE TABLE IF NOT EXISTS external_integrations (id TEXT PRIMARY KEY, system TEXT NOT NULL, provider TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PLANNED', capabilities_json TEXT NOT NULL DEFAULT '[]', config_json TEXT, last_sync_at TEXT, last_error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS idx_external_integrations_system_provider ON external_integrations(system, provider);
CREATE INDEX IF NOT EXISTS idx_external_integrations_status ON external_integrations(status);
CREATE TABLE IF NOT EXISTS crm_sync_events (id TEXT PRIMARY KEY, integration_id TEXT, entity_type TEXT NOT NULL, entity_id TEXT, direction TEXT NOT NULL, action TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'QUEUED', external_id TEXT, payload_json TEXT, error_message TEXT, occurred_at TEXT NOT NULL, created_at TEXT NOT NULL, FOREIGN KEY (integration_id) REFERENCES external_integrations(id));
CREATE INDEX IF NOT EXISTS idx_crm_sync_events_status ON crm_sync_events(status);
CREATE INDEX IF NOT EXISTS idx_crm_sync_events_entity ON crm_sync_events(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_crm_sync_events_integration ON crm_sync_events(integration_id);
CREATE TABLE IF NOT EXISTS autonomous_loops (id TEXT PRIMARY KEY, name TEXT NOT NULL, goal TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'BOUNDED_AUTONOMOUS', status TEXT NOT NULL DEFAULT 'ACTIVE', started_at TEXT NOT NULL, ends_at TEXT, cadence TEXT, timezone TEXT, success_metrics_json TEXT NOT NULL DEFAULT '[]', allowed_actions_json TEXT NOT NULL DEFAULT '[]', exception_policy_json TEXT NOT NULL DEFAULT '{}', strategy_json TEXT NOT NULL DEFAULT '{}', strategy_version INTEGER NOT NULL DEFAULT 1, checkpoint_count INTEGER NOT NULL DEFAULT 0, last_checkpoint_at TEXT, last_outcome_json TEXT, task_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, FOREIGN KEY (task_id) REFERENCES tasks(id));
CREATE INDEX IF NOT EXISTS idx_autonomous_loops_status ON autonomous_loops(status);
CREATE TABLE IF NOT EXISTS autonomous_loop_checkpoints (id TEXT PRIMARY KEY, loop_id TEXT NOT NULL, checkpoint_no INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'RUNNING', snapshot_json TEXT, outcome_json TEXT, strategy_before_json TEXT, strategy_after_json TEXT, exceptions_json TEXT, actions_json TEXT, started_at TEXT NOT NULL, finished_at TEXT, FOREIGN KEY (loop_id) REFERENCES autonomous_loops(id) ON DELETE CASCADE);
CREATE UNIQUE INDEX IF NOT EXISTS idx_loop_checkpoint_no ON autonomous_loop_checkpoints(loop_id, checkpoint_no);
CREATE INDEX IF NOT EXISTS idx_loop_checkpoints_status ON autonomous_loop_checkpoints(status);

-- Tenant-scoped episodic memory for autonomous objective planning and verification.
CREATE TABLE IF NOT EXISTS agent_episodes (
  id                  TEXT PRIMARY KEY,
  tenant_id           TEXT NOT NULL DEFAULT 'legacy',
  task_id             TEXT,
  objective           TEXT NOT NULL,
  objective_type      TEXT,
  status              TEXT NOT NULL,
  planner             TEXT,
  tool_sequence_json  TEXT NOT NULL DEFAULT '[]',
  result_summary      TEXT,
  quality_status      TEXT,
  quality_json        TEXT NOT NULL DEFAULT '{}',
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_episodes_tenant_type_updated
  ON agent_episodes (tenant_id, objective_type, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_episodes_tenant_task
  ON agent_episodes (tenant_id, task_id);


-- Each verified tenant has its own SQLite file; message rows and idempotency
-- keys are therefore isolated at the database-partition boundary.
CREATE TABLE IF NOT EXISTS agent_messages (
  id TEXT PRIMARY KEY,
  sender_agent_id TEXT NOT NULL,
  recipient_agent_id TEXT NOT NULL,
  message_type TEXT NOT NULL,
  subject TEXT,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACKNOWLEDGED')),
  correlation_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  acknowledged_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_agent_messages_inbox
  ON agent_messages (recipient_agent_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_messages_outbox
  ON agent_messages (sender_agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_messages_correlation
  ON agent_messages (correlation_id);
