BEGIN;

CREATE SCHEMA tahsili;
REVOKE ALL ON SCHEMA tahsili FROM PUBLIC;

CREATE TABLE tahsili.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tahsili.classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES tahsili.schools(id),
  grade smallint NOT NULL CHECK (grade BETWEEN 1 AND 3),
  class_code text NOT NULL CHECK (length(trim(class_code)) > 0),
  academic_year text NOT NULL,
  UNIQUE (school_id, academic_year, grade, class_code),
  UNIQUE (id, school_id)
);

CREATE TABLE tahsili.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES tahsili.schools(id),
  auth_subject text NOT NULL UNIQUE,
  display_name text NOT NULL CHECK (length(trim(display_name)) > 0),
  role text NOT NULL CHECK (role IN ('admin','deputy','teacher','student')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','active','disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, school_id, role)
);

CREATE TABLE tahsili.class_memberships (
  class_id uuid NOT NULL,
  account_id uuid NOT NULL,
  school_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('teacher','student')),
  PRIMARY KEY (class_id, account_id),
  FOREIGN KEY (class_id, school_id)
    REFERENCES tahsili.classes(id, school_id),
  FOREIGN KEY (account_id, school_id, role)
    REFERENCES tahsili.accounts(id, school_id, role)
);
CREATE INDEX class_memberships_account_idx
  ON tahsili.class_memberships(account_id);

CREATE TABLE tahsili.audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES tahsili.accounts(id),
  event_type text NOT NULL,
  target_type text,
  target_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE tahsili.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE tahsili.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE tahsili.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE tahsili.class_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE tahsili.audit_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON ALL TABLES IN SCHEMA tahsili FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA tahsili FROM PUBLIC;

COMMIT;

SELECT count(*) AS foundation_tables,
       count(*) FILTER (WHERE c.relrowsecurity) AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'tahsili' AND c.relkind = 'r';
