DO $$
BEGIN
  CREATE ROLE pramaan_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END
$$;

GRANT USAGE ON SCHEMA public TO pramaan_runtime;

CREATE TABLE IF NOT EXISTS public.organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('platform', 'issuer', 'company')),
  sandbox BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  organization_id TEXT REFERENCES public.organizations(id),
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.organization_memberships (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id),
  user_id TEXT NOT NULL REFERENCES public.users(id),
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id),
  expires_at BIGINT NOT NULL,
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.issuer_keys (
  organization_id TEXT PRIMARY KEY REFERENCES public.organizations(id),
  public_key_pem TEXT NOT NULL,
  key_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.students (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id),
  student_id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  programme TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  qualification TEXT NOT NULL,
  cgpa TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (organization_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.credentials (
  credential_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id),
  student_record_id TEXT NOT NULL REFERENCES public.students(id),
  payload_json TEXT NOT NULL,
  signature TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ISSUED', 'REVOKED')),
  issued_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.cases (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES public.organizations(id),
  issuer_id TEXT NOT NULL REFERENCES public.organizations(id),
  candidate_user_id TEXT NOT NULL REFERENCES public.users(id),
  candidate_name TEXT NOT NULL,
  position TEXT NOT NULL,
  verification_types_json TEXT NOT NULL,
  required_documents_json TEXT NOT NULL,
  purpose TEXT NOT NULL,
  status TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.consents (
  case_id TEXT PRIMARY KEY REFERENCES public.cases(id),
  candidate_user_id TEXT NOT NULL REFERENCES public.users(id),
  granted SMALLINT NOT NULL CHECK (granted IN (0, 1)),
  scope_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.documents (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES public.cases(id),
  uploaded_by TEXT NOT NULL REFERENCES public.users(id),
  original_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  storage_name TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL,
  extraction_json TEXT NOT NULL,
  extraction_status TEXT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.issuer_responses (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES public.cases(id),
  credential_id TEXT NOT NULL,
  issuer_id TEXT NOT NULL REFERENCES public.organizations(id),
  response_json TEXT NOT NULL,
  signature TEXT NOT NULL,
  signature_valid SMALLINT NOT NULL CHECK (signature_valid IN (0, 1)),
  received_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.verification_results (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES public.cases(id),
  document_id TEXT NOT NULL REFERENCES public.documents(id),
  outcome TEXT NOT NULL,
  checks_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.audit_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT REFERENCES public.organizations(id),
  actor_user_id TEXT REFERENCES public.users(id),
  case_id TEXT REFERENCES public.cases(id),
  action TEXT NOT NULL,
  detail_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.api_clients (
  id TEXT PRIMARY KEY,
  organization_id TEXT REFERENCES public.organizations(id),
  name TEXT NOT NULL,
  client_id TEXT NOT NULL UNIQUE,
  secret_hash TEXT NOT NULL,
  scopes_json TEXT NOT NULL DEFAULT '[]',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.integration_configs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id),
  provider TEXT NOT NULL,
  display_name TEXT NOT NULL,
  endpoint_url TEXT,
  config_json TEXT NOT NULL DEFAULT '{}',
  secret_ref TEXT,
  active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (organization_id, provider)
);

GRANT SELECT ON public.schema_migrations TO pramaan_runtime;

CREATE INDEX IF NOT EXISTS idx_cases_company ON public.cases(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_candidate ON public.cases(candidate_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_issuer ON public.cases(issuer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_students_issuer ON public.students(organization_id, student_id);
CREATE INDEX IF NOT EXISTS idx_credentials_issuer ON public.credentials(organization_id, credential_id);
CREATE INDEX IF NOT EXISTS idx_documents_case ON public.documents(case_id, uploaded_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_org ON public.audit_events(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON public.organization_memberships(user_id, status);
CREATE INDEX IF NOT EXISTS idx_api_clients_org ON public.api_clients(organization_id, active);
CREATE INDEX IF NOT EXISTS idx_integrations_org ON public.integration_configs(organization_id, active);

CREATE OR REPLACE FUNCTION public.pramaan_user_id() RETURNS TEXT
LANGUAGE SQL STABLE AS $$ SELECT NULLIF(current_setting('pramaan.user_id', TRUE), '') $$;
CREATE OR REPLACE FUNCTION public.pramaan_organization_id() RETURNS TEXT
LANGUAGE SQL STABLE AS $$ SELECT NULLIF(current_setting('pramaan.organization_id', TRUE), '') $$;
CREATE OR REPLACE FUNCTION public.pramaan_role() RETURNS TEXT
LANGUAGE SQL STABLE AS $$ SELECT NULLIF(current_setting('pramaan.role', TRUE), '') $$;
CREATE OR REPLACE FUNCTION public.pramaan_has_active_consent(case_key TEXT) RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.consents c
    WHERE c.case_id = case_key AND c.granted = 1 AND c.revoked_at IS NULL
  )
$$;

REVOKE EXECUTE ON FUNCTION public.pramaan_has_active_consent(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pramaan_user_id() TO pramaan_runtime;
GRANT EXECUTE ON FUNCTION public.pramaan_organization_id() TO pramaan_runtime;
GRANT EXECUTE ON FUNCTION public.pramaan_role() TO pramaan_runtime;
GRANT EXECUTE ON FUNCTION public.pramaan_has_active_consent(TEXT) TO pramaan_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.organizations, public.users, public.organization_memberships, public.sessions,
  public.issuer_keys, public.students, public.credentials, public.cases, public.consents,
  public.documents, public.issuer_responses, public.verification_results, public.audit_events,
  public.api_clients, public.integration_configs
TO pramaan_runtime;

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issuer_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issuer_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_configs ENABLE ROW LEVEL SECURITY;

CREATE POLICY organizations_read ON public.organizations FOR SELECT TO pramaan_runtime
  USING (kind = 'issuer' OR id = public.pramaan_organization_id() OR public.pramaan_role() = 'platform_admin');
CREATE POLICY organizations_admin_write ON public.organizations FOR ALL TO pramaan_runtime
  USING (public.pramaan_role() = 'platform_admin') WITH CHECK (public.pramaan_role() = 'platform_admin');

CREATE POLICY users_scoped_read ON public.users FOR SELECT TO pramaan_runtime
  USING (
    id = public.pramaan_user_id()
    OR username = current_setting('pramaan.login_username', TRUE)
    OR organization_id = public.pramaan_organization_id()
    OR public.pramaan_role() = 'platform_admin'
  );
CREATE POLICY users_admin_write ON public.users FOR ALL TO pramaan_runtime
  USING (public.pramaan_role() = 'platform_admin')
  WITH CHECK (public.pramaan_role() = 'platform_admin');

CREATE POLICY memberships_scoped ON public.organization_memberships FOR ALL TO pramaan_runtime
  USING (user_id = public.pramaan_user_id() OR organization_id = public.pramaan_organization_id() OR public.pramaan_role() = 'platform_admin')
  WITH CHECK (organization_id = public.pramaan_organization_id() OR public.pramaan_role() = 'platform_admin');
CREATE POLICY sessions_scoped ON public.sessions FOR ALL TO pramaan_runtime
  USING (user_id = public.pramaan_user_id() OR public.pramaan_role() = 'platform_admin')
  WITH CHECK (user_id = public.pramaan_user_id() OR public.pramaan_role() = 'platform_admin');

CREATE POLICY issuer_keys_scoped ON public.issuer_keys FOR ALL TO pramaan_runtime
  USING (
    organization_id = public.pramaan_organization_id()
    OR public.pramaan_role() = 'platform_admin'
    OR EXISTS (SELECT 1 FROM public.cases c WHERE c.issuer_id = issuer_keys.organization_id
      AND c.company_id = public.pramaan_organization_id() AND public.pramaan_has_active_consent(c.id))
  )
  WITH CHECK (organization_id = public.pramaan_organization_id() OR public.pramaan_role() = 'platform_admin');
CREATE POLICY students_scoped ON public.students FOR ALL TO pramaan_runtime
  USING (organization_id = public.pramaan_organization_id() OR public.pramaan_role() = 'platform_admin')
  WITH CHECK (organization_id = public.pramaan_organization_id() OR public.pramaan_role() = 'platform_admin');
CREATE POLICY credentials_scoped ON public.credentials FOR ALL TO pramaan_runtime
  USING (
    organization_id = public.pramaan_organization_id()
    OR public.pramaan_role() = 'platform_admin'
    OR EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.issuer_id = credentials.organization_id
        AND c.company_id = public.pramaan_organization_id()
        AND public.pramaan_has_active_consent(c.id)
    )
  )
  WITH CHECK (organization_id = public.pramaan_organization_id() OR public.pramaan_role() = 'platform_admin');

CREATE POLICY cases_scoped ON public.cases FOR ALL TO pramaan_runtime
  USING (
    company_id = public.pramaan_organization_id()
    OR candidate_user_id = public.pramaan_user_id()
    OR (issuer_id = public.pramaan_organization_id() AND public.pramaan_has_active_consent(id))
    OR public.pramaan_role() = 'platform_admin'
  )
  WITH CHECK (company_id = public.pramaan_organization_id()
    OR candidate_user_id = public.pramaan_user_id()
    OR public.pramaan_role() = 'platform_admin');
CREATE POLICY consents_scoped ON public.consents FOR ALL TO pramaan_runtime
  USING (
    candidate_user_id = public.pramaan_user_id()
    OR EXISTS (SELECT 1 FROM public.cases c WHERE c.id = consents.case_id AND c.company_id = public.pramaan_organization_id())
    OR (public.pramaan_has_active_consent(case_id) AND EXISTS (
      SELECT 1 FROM public.cases c WHERE c.id = consents.case_id AND c.issuer_id = public.pramaan_organization_id()
    ))
    OR public.pramaan_role() = 'platform_admin'
  )
  WITH CHECK (candidate_user_id = public.pramaan_user_id() OR public.pramaan_role() = 'platform_admin');
CREATE POLICY documents_scoped ON public.documents FOR ALL TO pramaan_runtime
  USING (
    EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.id = documents.case_id
        AND (c.company_id = public.pramaan_organization_id()
          OR c.candidate_user_id = public.pramaan_user_id()
          OR (c.issuer_id = public.pramaan_organization_id() AND public.pramaan_has_active_consent(c.id))
          OR public.pramaan_role() = 'platform_admin')
    )
  )
  WITH CHECK (uploaded_by = public.pramaan_user_id() AND EXISTS (
    SELECT 1 FROM public.cases c
    WHERE c.id = documents.case_id AND c.company_id = public.pramaan_organization_id()
      AND public.pramaan_has_active_consent(c.id)
  ));
CREATE POLICY issuer_responses_scoped ON public.issuer_responses FOR ALL TO pramaan_runtime
  USING (
    (issuer_id = public.pramaan_organization_id() AND public.pramaan_has_active_consent(case_id))
    OR EXISTS (SELECT 1 FROM public.cases c WHERE c.id = issuer_responses.case_id AND
      (c.company_id = public.pramaan_organization_id() OR c.candidate_user_id = public.pramaan_user_id())
      AND public.pramaan_has_active_consent(c.id))
    OR public.pramaan_role() = 'platform_admin'
  )
  WITH CHECK (public.pramaan_role() = 'platform_admin' OR EXISTS (
    SELECT 1 FROM public.cases c WHERE c.id = issuer_responses.case_id
      AND c.company_id = public.pramaan_organization_id()
      AND c.issuer_id = issuer_responses.issuer_id
      AND public.pramaan_has_active_consent(c.id)
  ));
CREATE POLICY verification_results_scoped ON public.verification_results FOR ALL TO pramaan_runtime
  USING (EXISTS (
    SELECT 1 FROM public.cases c WHERE c.id = verification_results.case_id
      AND (c.company_id = public.pramaan_organization_id() OR c.candidate_user_id = public.pramaan_user_id()
        OR (c.issuer_id = public.pramaan_organization_id() AND public.pramaan_has_active_consent(c.id))
        OR public.pramaan_role() = 'platform_admin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.cases c WHERE c.id = verification_results.case_id
      AND c.company_id = public.pramaan_organization_id()
      AND public.pramaan_has_active_consent(c.id)
  ));
CREATE POLICY audit_events_scoped ON public.audit_events FOR ALL TO pramaan_runtime
  USING (
    organization_id = public.pramaan_organization_id()
    OR actor_user_id = public.pramaan_user_id()
    OR (case_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.cases c WHERE c.id = audit_events.case_id
        AND (c.candidate_user_id = public.pramaan_user_id()
          OR c.company_id = public.pramaan_organization_id()
          OR (c.issuer_id = public.pramaan_organization_id() AND public.pramaan_has_active_consent(c.id)))
    ))
    OR public.pramaan_role() = 'platform_admin'
  )
  WITH CHECK (
    public.pramaan_role() = 'platform_admin'
    OR (actor_user_id = public.pramaan_user_id() AND (
      organization_id = public.pramaan_organization_id()
      OR (case_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.cases c WHERE c.id = audit_events.case_id
          AND (c.candidate_user_id = public.pramaan_user_id()
            OR c.company_id = public.pramaan_organization_id()
            OR (c.issuer_id = public.pramaan_organization_id() AND public.pramaan_has_active_consent(c.id)))
      ))
    ))
    OR (actor_user_id IS NULL AND case_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.cases c WHERE c.id = audit_events.case_id
        AND c.company_id = public.pramaan_organization_id()
        AND public.pramaan_has_active_consent(c.id)
    ))
  );

CREATE POLICY api_clients_scoped ON public.api_clients FOR ALL TO pramaan_runtime
  USING ((organization_id = public.pramaan_organization_id() AND public.pramaan_role() IN ('institution_admin', 'company_admin'))
    OR public.pramaan_role() = 'platform_admin')
  WITH CHECK ((organization_id = public.pramaan_organization_id() AND public.pramaan_role() IN ('institution_admin', 'company_admin'))
    OR public.pramaan_role() = 'platform_admin');
CREATE POLICY integration_configs_scoped ON public.integration_configs FOR ALL TO pramaan_runtime
  USING ((organization_id = public.pramaan_organization_id() AND public.pramaan_role() IN ('institution_admin', 'company_admin'))
    OR public.pramaan_role() = 'platform_admin')
  WITH CHECK ((organization_id = public.pramaan_organization_id() AND public.pramaan_role() IN ('institution_admin', 'company_admin'))
    OR public.pramaan_role() = 'platform_admin');
