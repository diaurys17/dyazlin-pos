-- ============================================================================
-- D'YAZLIN VARIEDADES — Usuarios completos, Roles flexibles y Protección Admin
-- ============================================================================

-- 1. Ampliar roles permitidos (incluye SUPERVISOR además de ADMIN, CAJERA, TIKTOK)
ALTER TABLE public.usuarios DROP CONSTRAINT IF EXISTS usuarios_rol_check;
ALTER TABLE public.usuarios
  ADD CONSTRAINT usuarios_rol_check CHECK (rol IN ('ADMIN', 'SUPERVISOR', 'CAJERA', 'TIKTOK'));

-- 2. Campos adicionales para administración completa de equipo y permisos a gusto
ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS telefono TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS notas TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS permisos JSONB,
  ADD COLUMN IF NOT EXISTS es_protegido BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS ultimo_acceso TIMESTAMPTZ;

-- 3. Asegurar los 2 usuarios fundamentales por defecto (Admin protegido + Cajero)
UPDATE public.usuarios
SET nombre = 'Administradora',
    rol = 'ADMIN',
    activo = TRUE,
    es_protegido = TRUE,
    permisos = NULL,
    updated_at = NOW()
WHERE id = '11111111-1111-1111-1111-111111111111';

UPDATE public.usuarios
SET nombre = 'Cajero',
    updated_at = NOW()
WHERE id = '33333333-3333-3333-3333-333333333333';

-- Limpiar los 2 usuarios extra del seed anterior solo si no tienen historial de operaciones
DELETE FROM public.usuarios u
WHERE u.id IN (
  '22222222-2222-2222-2222-222222222222',
  '44444444-4444-4444-4444-444444444444'
)
AND NOT EXISTS (SELECT 1 FROM public.ventas v WHERE v.usuario_id = u.id)
AND NOT EXISTS (SELECT 1 FROM public.turnos_caja t WHERE t.usuario_id = u.id)
AND NOT EXISTS (SELECT 1 FROM public.pedidos_tiktok p WHERE p.creado_por = u.id)
AND NOT EXISTS (SELECT 1 FROM public.devoluciones_vales d WHERE d.autorizado_por_admin_id = u.id);

-- Si alguno no pudo borrarse por tener turnos/ventas previas, ocultarlo del login
UPDATE public.usuarios
SET activo = FALSE,
    updated_at = NOW()
WHERE id IN (
  '22222222-2222-2222-2222-222222222222',
  '44444444-4444-4444-4444-444444444444'
);

-- 4. Trigger de protección para impedir eliminar, suspender o degradar al Admin principal
CREATE OR REPLACE FUNCTION public.fn_protect_root_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.es_protegido THEN
    RAISE EXCEPTION 'El administrador principal está protegido y no se puede eliminar.';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.es_protegido THEN
    IF NEW.rol <> 'ADMIN' THEN
      RAISE EXCEPTION 'El administrador principal debe conservar el rol ADMIN.';
    END IF;
    IF NOT NEW.activo THEN
      RAISE EXCEPTION 'El administrador principal no se puede desactivar.';
    END IF;
    NEW.es_protegido := TRUE;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_root_admin ON public.usuarios;
CREATE TRIGGER trg_protect_root_admin
BEFORE UPDATE OR DELETE ON public.usuarios
FOR EACH ROW
EXECUTE FUNCTION public.fn_protect_root_admin();
