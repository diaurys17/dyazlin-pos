-- ============================================================================
-- D'YAZLIN VARIEDADES — Campo de notas y tallas habituales para Clientas VIP
-- ============================================================================

ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS notas text NOT NULL DEFAULT '';
