-- ============================================================================
-- D'YAZLIN VARIEDADES — Limpiar salto de línea literal en pie_ticket
-- ============================================================================

UPDATE public.tienda_config
SET pie_ticket = REPLACE(pie_ticket, '\n', E'\n'),
    updated_at = NOW()
WHERE pie_ticket LIKE '%\n%';

ALTER TABLE public.tienda_config
  ALTER COLUMN pie_ticket SET DEFAULT E'¡Gracias por su compra!\nCambios dentro de 7 días con etiqueta y ticket.';
