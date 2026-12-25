-- PostgreSQL-only ownership integrity constraints complementing migration 0134.
-- Safe and idempotent to re-run after horse_co_owners orphan & order checks pass.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'horse_co_owners_horse_id_fkey'
      AND conrelid = 'public.horse_co_owners'::regclass
  ) THEN
    ALTER TABLE public.horse_co_owners
      ADD CONSTRAINT horse_co_owners_horse_id_fkey
      FOREIGN KEY (horse_id) REFERENCES public.horses(id) ON DELETE CASCADE;
  END IF;
END $$;

DROP INDEX IF EXISTS public.idx_hco_horse;

CREATE UNIQUE INDEX IF NOT EXISTS uq_horse_co_owners_horse_order
  ON public.horse_co_owners(horse_id, owner_order);

CREATE UNIQUE INDEX IF NOT EXISTS uq_horse_co_owners_current_person
  ON public.horse_co_owners(horse_id, person_id)
  WHERE person_id IS NOT NULL AND is_current = 1;
