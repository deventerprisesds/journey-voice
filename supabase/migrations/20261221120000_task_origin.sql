-- WHAT:       public.tasks.origin -- where each task came from (surface, agent/chat/turn, the words it was
--             made from) -- plus a BEFORE INSERT safety net that stamps {"via":"unrecorded", db_role, client}
--             on any insert that brings no origin, so a writer that does not identify itself is COUNTABLE.
-- WHY:        Owner 2026-12-20: "Task creation needs to be improved to be more traceable." Task eace1c41
--             ("Send minor update to Jayson", 2026-12-14 21:07 ET) could not be traced: source_id NULL, no
--             tags, huddle-proxy dropped Huddle's context, the quick-add trace stopped in July.
-- SUPERSEDES: nothing.  SUPERSEDED-BY: nothing -- current.
-- EVIDENCE:   .claude/actions.md ACT:task-origin; supabase/functions/_shared/task-origin.ts
-- Additive + nullable: existing rows keep origin NULL ("created before origin tracking"). The trigger
-- never fails an insert: every lookup is guarded and it only fills a NULL.

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS origin jsonb;
COMMENT ON COLUMN public.tasks.origin IS
  'Where the task came from: {via, tool?, input?, agent_id?, huddle_id?, turn_id?, call_session_id?, ref?, at}. via=unrecorded means the writer set none (stamped by trg_stamp_task_origin).';

CREATE OR REPLACE FUNCTION public.stamp_task_origin()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  claims jsonb;
  hdrs jsonb;
BEGIN
  IF NEW.origin IS NOT NULL THEN
    RETURN NEW;
  END IF;
  BEGIN
    claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  EXCEPTION WHEN others THEN
    claims := NULL;
  END;
  BEGIN
    hdrs := nullif(current_setting('request.headers', true), '')::jsonb;
  EXCEPTION WHEN others THEN
    hdrs := NULL;
  END;
  NEW.origin := jsonb_strip_nulls(jsonb_build_object(
    'via', 'unrecorded',
    'db_role', coalesce(claims->>'role', current_user::text),
    'client', left(hdrs->>'x-client-info', 120),
    'at', now()
  ));
  RETURN NEW;
EXCEPTION WHEN others THEN
  RETURN NEW; -- never block a task write over provenance
END;
$$;

DROP TRIGGER IF EXISTS trg_stamp_task_origin ON public.tasks;
CREATE TRIGGER trg_stamp_task_origin
  BEFORE INSERT ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.stamp_task_origin();
