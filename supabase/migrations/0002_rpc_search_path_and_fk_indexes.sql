-- ============================================================================
-- D'YAZLIN VARIEDADES — Seguridad en search_path de RPCs e índices de claves foráneas
-- ============================================================================

ALTER FUNCTION public.rpc_crear_venta_atomica(jsonb, jsonb, boolean)
  SET search_path = public, pg_temp;

ALTER FUNCTION public.rpc_anular_venta_atomica(uuid, uuid, text)
  SET search_path = public, pg_temp;

ALTER FUNCTION public.rpc_crear_pedido_tiktok(jsonb, jsonb)
  SET search_path = public, pg_temp;

ALTER FUNCTION public.rpc_cancelar_pedido_tiktok(uuid, uuid)
  SET search_path = public, pg_temp;

ALTER FUNCTION public.rpc_completar_pedido_como_venta(uuid, uuid, uuid, text, text)
  SET search_path = public, pg_temp;

-- Índices para claves foráneas (mejora JOINs, filtros y eliminación en cascada)
CREATE INDEX IF NOT EXISTS idx_productos_categoria_id ON public.productos (categoria_id);
CREATE INDEX IF NOT EXISTS idx_turnos_caja_usuario_id ON public.turnos_caja (usuario_id);

CREATE INDEX IF NOT EXISTS idx_ventas_cliente_id ON public.ventas (cliente_id);
CREATE INDEX IF NOT EXISTS idx_ventas_usuario_id ON public.ventas (usuario_id);
CREATE INDEX IF NOT EXISTS idx_ventas_turno_caja_id ON public.ventas (turno_caja_id);

CREATE INDEX IF NOT EXISTS idx_venta_items_venta_id ON public.venta_items (venta_id);
CREATE INDEX IF NOT EXISTS idx_venta_items_producto_id ON public.venta_items (producto_id);

CREATE INDEX IF NOT EXISTS idx_pedidos_tiktok_cliente_id ON public.pedidos_tiktok (cliente_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_tiktok_creado_por ON public.pedidos_tiktok (creado_por);
CREATE INDEX IF NOT EXISTS idx_pedidos_tiktok_venta_id ON public.pedidos_tiktok (venta_id);

CREATE INDEX IF NOT EXISTS idx_pedido_items_pedido_id ON public.pedido_items (pedido_id);
CREATE INDEX IF NOT EXISTS idx_pedido_items_producto_id ON public.pedido_items (producto_id);

CREATE INDEX IF NOT EXISTS idx_devoluciones_vales_venta_original_id ON public.devoluciones_vales (venta_original_id);
CREATE INDEX IF NOT EXISTS idx_devoluciones_vales_autorizado_por_admin_id ON public.devoluciones_vales (autorizado_por_admin_id);
CREATE INDEX IF NOT EXISTS idx_devoluciones_vales_cliente_id ON public.devoluciones_vales (cliente_id);

CREATE INDEX IF NOT EXISTS idx_movimientos_inventario_producto_id ON public.movimientos_inventario (producto_id);
CREATE INDEX IF NOT EXISTS idx_movimientos_inventario_usuario_id ON public.movimientos_inventario (usuario_id);
