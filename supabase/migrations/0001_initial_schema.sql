-- ============================================================================
-- D'YAZLIN VARIEDADES — Esquema PostgreSQL / Supabase (Gratis $0/mes)
-- Compatible con sincronización Offline-First (SQLite) + Móvil PWA (TikTok)
-- Preparado a futuro para: Fotos de prendas (imagen_url) y DGII e-CF
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Configuración general de la tienda
CREATE TABLE IF NOT EXISTS tienda_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  nombre_tienda TEXT NOT NULL DEFAULT 'D''YAZLIN VARIEDADES',
  eslogan TEXT NOT NULL DEFAULT 'Moda, Estilo y Variedades',
  telefono TEXT NOT NULL DEFAULT '',
  direccion TEXT NOT NULL DEFAULT 'Santiago de los Caballeros, RD',
  rnc TEXT,
  modo_fiscal TEXT NOT NULL DEFAULT 'INTERNO' CHECK (modo_fiscal IN ('INTERNO', 'NCF', 'ECF')),
  tasa_itbis NUMERIC(5,4) NOT NULL DEFAULT 0,
  cuadre_caja_obligatorio BOOLEAN NOT NULL DEFAULT TRUE,
  descuento_max_cajera_pct NUMERIC(5,2) NOT NULL DEFAULT 10,
  impresora_recibos TEXT NOT NULL DEFAULT '',
  impresora_recibos_tipo TEXT NOT NULL DEFAULT 'WINDOWS_RAW' CHECK (impresora_recibos_tipo IN ('WINDOWS_RAW', 'NETWORK_IP', 'BROWSER')),
  impresora_recibos_ip TEXT,
  impresora_etiquetas TEXT NOT NULL DEFAULT '',
  impresora_etiquetas_modo TEXT NOT NULL DEFAULT 'TSPL_RAW' CHECK (impresora_etiquetas_modo IN ('TSPL_RAW', 'WINDOWS_PRINT')),
  abrir_gaveta_automatico BOOLEAN NOT NULL DEFAULT TRUE,
  pie_ticket TEXT NOT NULL DEFAULT 'Gracias por su compra!\nCambios dentro de 7 dias con etiqueta y ticket.',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Usuarios y Roles (ADMIN = Dueña/Socio | CAJERA = Tienda | TIKTOK = Ventas en vivo)
CREATE TABLE IF NOT EXISTS usuarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  pin_caja TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('ADMIN', 'CAJERA', 'TIKTOK')),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Categorías de ropa
CREATE TABLE IF NOT EXISTS categorias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre TEXT NOT NULL UNIQUE,
  prefijo_sku TEXT NOT NULL DEFAULT 'DY',
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Productos / Prendas (Híbrido: piezas únicas y modelos con stock)
CREATE TABLE IF NOT EXISTS productos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_barras TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  categoria_id UUID REFERENCES categorias(id) ON DELETE SET NULL,
  talla TEXT NOT NULL DEFAULT 'Única',
  color TEXT NOT NULL DEFAULT '',
  es_pieza_unica BOOLEAN NOT NULL DEFAULT FALSE,
  costo_compra NUMERIC(12,2) NOT NULL DEFAULT 0,
  precio_detalle NUMERIC(12,2) NOT NULL DEFAULT 0,
  precio_mayor NUMERIC(12,2) NOT NULL DEFAULT 0,
  minimo_mayor INT NOT NULL DEFAULT 3,
  stock_total INT NOT NULL DEFAULT 0,
  stock_reservado INT NOT NULL DEFAULT 0,
  stock_disponible INT GENERATED ALWAYS AS (GREATEST(0, stock_total - stock_reservado)) STORED,
  imagen_url TEXT, -- Reservado en NULL para futura actualización de fotos
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_productos_codigo ON productos(codigo_barras);
CREATE INDEX IF NOT EXISTS idx_productos_nombre ON productos(nombre);

-- 5. Clientes (Tienda física y TikTok/Envíos)
CREATE TABLE IF NOT EXISTS clientes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre TEXT NOT NULL,
  usuario_tiktok TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT '',
  direccion TEXT NOT NULL DEFAULT '',
  ciudad_provincia TEXT NOT NULL DEFAULT '',
  rnc_cedula TEXT, -- Reservado para futura actualización DGII
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Turnos y Cuadres de Caja
CREATE TABLE IF NOT EXISTS turnos_caja (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES usuarios(id),
  fecha_apertura TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fondo_inicial NUMERIC(12,2) NOT NULL DEFAULT 0,
  fecha_cierre TIMESTAMPTZ,
  efectivo_esperado NUMERIC(12,2) NOT NULL DEFAULT 0,
  efectivo_contado NUMERIC(12,2),
  tarjeta_esperado NUMERIC(12,2) NOT NULL DEFAULT 0,
  tarjeta_contado NUMERIC(12,2),
  transferencia_esperado NUMERIC(12,2) NOT NULL DEFAULT 0,
  transferencia_contado NUMERIC(12,2),
  diferencia NUMERIC(12,2),
  notas_cierre TEXT,
  estado TEXT NOT NULL DEFAULT 'ABIERTO' CHECK (estado IN ('ABIERTO', 'CERRADO'))
);

-- 7. Ventas (Incluye campos fiscales preparados para futura actualización DGII e-CF)
CREATE TABLE IF NOT EXISTS ventas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_ticket TEXT NOT NULL UNIQUE,
  canal TEXT NOT NULL CHECK (canal IN ('TIENDA_FISICA', 'TIKTOK_ENVIO')),
  cliente_id UUID REFERENCES clientes(id) ON DELETE SET NULL,
  usuario_id UUID NOT NULL REFERENCES usuarios(id),
  turno_caja_id UUID REFERENCES turnos_caja(id) ON DELETE SET NULL,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  descuento_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  itbis_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  costo_envio NUMERIC(12,2) NOT NULL DEFAULT 0,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  metodo_pago TEXT NOT NULL CHECK (metodo_pago IN ('EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'MIXTO', 'VALE')),
  monto_efectivo NUMERIC(12,2) NOT NULL DEFAULT 0,
  monto_tarjeta NUMERIC(12,2) NOT NULL DEFAULT 0,
  monto_transferencia NUMERIC(12,2) NOT NULL DEFAULT 0,
  monto_vale NUMERIC(12,2) NOT NULL DEFAULT 0,
  vale_codigo_usado TEXT,
  referencia_transferencia TEXT,
  cambio_devuelto NUMERIC(12,2) NOT NULL DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'COMPLETADA' CHECK (estado IN ('COMPLETADA', 'ANULADA', 'DEVUELTA_PARCIAL')),
  -- Campos DGII reservados para futuro
  tipo_comprobante TEXT NOT NULL DEFAULT 'INT',
  ncf_ecf TEXT,
  dgii_estado TEXT,
  dgii_track_id TEXT,
  dgii_qr_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ventas_fecha ON ventas(created_at DESC);

CREATE TABLE IF NOT EXISTS venta_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venta_id UUID NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
  producto_id UUID NOT NULL REFERENCES productos(id),
  codigo_snapshot TEXT NOT NULL,
  nombre_snapshot TEXT NOT NULL,
  talla_snapshot TEXT NOT NULL DEFAULT 'Única',
  cantidad INT NOT NULL CHECK (cantidad > 0),
  tipo_precio TEXT NOT NULL CHECK (tipo_precio IN ('DETALLE', 'MAYOR', 'MANUAL')),
  precio_unitario NUMERIC(12,2) NOT NULL,
  costo_unitario_snapshot NUMERIC(12,2) NOT NULL DEFAULT 0,
  descuento NUMERIC(12,2) NOT NULL DEFAULT 0,
  subtotal NUMERIC(12,2) NOT NULL
);

-- 8. Pedidos TikTok y Envíos
CREATE TABLE IF NOT EXISTS pedidos_tiktok (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_pedido TEXT NOT NULL UNIQUE,
  cliente_id UUID NOT NULL REFERENCES clientes(id),
  creado_por UUID NOT NULL REFERENCES usuarios(id),
  estado_pago TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado_pago IN ('PENDIENTE', 'ABONADO', 'PAGADO')),
  monto_abonado NUMERIC(12,2) NOT NULL DEFAULT 0,
  referencia_pago TEXT,
  estado_envio TEXT NOT NULL DEFAULT 'APARTADO' CHECK (estado_envio IN ('APARTADO', 'EMPACADO', 'EN_RUTA', 'ENTREGADO', 'CANCELADO')),
  tipo_entrega TEXT NOT NULL DEFAULT 'PAQUETERIA' CHECK (tipo_entrega IN ('RECOGER_TIENDA', 'DELIVERY_LOCAL', 'PAQUETERIA')),
  empresa_envio TEXT NOT NULL DEFAULT '',
  costo_envio NUMERIC(12,2) NOT NULL DEFAULT 0,
  subtotal_productos NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_pedido NUMERIC(12,2) NOT NULL DEFAULT 0,
  notas TEXT NOT NULL DEFAULT '',
  fecha_limite_apartado TIMESTAMPTZ,
  venta_id UUID REFERENCES ventas(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pedidos_estado ON pedidos_tiktok(estado_envio, created_at DESC);

CREATE TABLE IF NOT EXISTS pedido_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL REFERENCES pedidos_tiktok(id) ON DELETE CASCADE,
  producto_id UUID NOT NULL REFERENCES productos(id),
  codigo_snapshot TEXT NOT NULL,
  nombre_snapshot TEXT NOT NULL,
  talla_snapshot TEXT NOT NULL DEFAULT 'Única',
  cantidad INT NOT NULL CHECK (cantidad > 0),
  precio_unitario NUMERIC(12,2) NOT NULL,
  subtotal NUMERIC(12,2) NOT NULL
);

-- 9. Devoluciones y Vales de Saldo a Favor
CREATE TABLE IF NOT EXISTS devoluciones_vales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venta_original_id UUID NOT NULL REFERENCES ventas(id),
  autorizado_por_admin_id UUID NOT NULL REFERENCES usuarios(id),
  cliente_id UUID REFERENCES clientes(id) ON DELETE SET NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('CAMBIO_PRENDA', 'SALDO_A_FAVOR')),
  monto_credito NUMERIC(12,2) NOT NULL,
  saldo_disponible NUMERIC(12,2) NOT NULL DEFAULT 0,
  codigo_vale TEXT NOT NULL UNIQUE,
  motivo TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Movimientos de Inventario (Kardex / Auditoría)
CREATE TABLE IF NOT EXISTS movimientos_inventario (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  producto_id UUID NOT NULL REFERENCES productos(id),
  tipo TEXT NOT NULL,
  cantidad_delta INT NOT NULL,
  motivo TEXT NOT NULL DEFAULT '',
  usuario_id UUID REFERENCES usuarios(id) ON DELETE SET NULL,
  referencia_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- FUNCIONES ATÓMICAS RPC (Evitan doble venta entre Caja PC y Celulares TikTok)
-- ============================================================================

CREATE OR REPLACE FUNCTION rpc_crear_venta_atomica(
  p_venta jsonb,
  p_items jsonb,
  p_strict_stock BOOLEAN DEFAULT TRUE
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_item jsonb;
  v_prod RECORD;
  v_qty INT;
  v_venta_id UUID := (p_venta->>'id')::UUID;
  v_turno_id UUID := NULLIF(p_venta->>'turno_caja_id', '')::UUID;
  v_vale_code TEXT := NULLIF(p_venta->>'vale_codigo_usado', '');
  v_monto_vale NUMERIC := COALESCE((p_venta->>'monto_vale')::NUMERIC, 0);
BEGIN
  -- Idempotencia para sincronización offline-first
  IF EXISTS (SELECT 1 FROM ventas WHERE id = v_venta_id) THEN
    RETURN;
  END IF;

  INSERT INTO ventas (
    id, numero_ticket, canal, cliente_id, usuario_id, turno_caja_id,
    subtotal, descuento_total, itbis_total, costo_envio, total,
    metodo_pago, monto_efectivo, monto_tarjeta, monto_transferencia,
    monto_vale, vale_codigo_usado, referencia_transferencia, cambio_devuelto,
    estado, tipo_comprobante, created_at
  ) VALUES (
    v_venta_id,
    p_venta->>'numero_ticket',
    p_venta->>'canal',
    NULLIF(p_venta->>'cliente_id', '')::UUID,
    (p_venta->>'usuario_id')::UUID,
    v_turno_id,
    (p_venta->>'subtotal')::NUMERIC,
    (p_venta->>'descuento_total')::NUMERIC,
    (p_venta->>'itbis_total')::NUMERIC,
    (p_venta->>'costo_envio')::NUMERIC,
    (p_venta->>'total')::NUMERIC,
    p_venta->>'metodo_pago',
    (p_venta->>'monto_efectivo')::NUMERIC,
    (p_venta->>'monto_tarjeta')::NUMERIC,
    (p_venta->>'monto_transferencia')::NUMERIC,
    v_monto_vale,
    v_vale_code,
    NULLIF(p_venta->>'referencia_transferencia', ''),
    (p_venta->>'cambio_devuelto')::NUMERIC,
    'COMPLETADA',
    COALESCE(p_venta->>'tipo_comprobante', 'INT'),
    COALESCE((p_venta->>'created_at')::TIMESTAMPTZ, NOW())
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'cantidad')::INT;
    SELECT * INTO v_prod FROM productos WHERE id = (v_item->>'producto_id')::UUID FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Producto no encontrado: %', v_item->>'producto_id';
    END IF;
    IF p_strict_stock AND v_prod.stock_disponible < v_qty THEN
      RAISE EXCEPTION 'Stock disponible insuficiente para "%" (disponible: %, pedido: %). Puede estar apartado en TikTok.', v_prod.nombre, v_prod.stock_disponible, v_qty;
    END IF;

    UPDATE productos
    SET stock_total = GREATEST(0, stock_total - v_qty),
        updated_at = NOW()
    WHERE id = v_prod.id;

    INSERT INTO venta_items (
      id, venta_id, producto_id, codigo_snapshot, nombre_snapshot, talla_snapshot,
      cantidad, tipo_precio, precio_unitario, costo_unitario_snapshot, descuento, subtotal
    ) VALUES (
      (v_item->>'id')::UUID,
      v_venta_id,
      v_prod.id,
      v_item->>'codigo_snapshot',
      v_item->>'nombre_snapshot',
      COALESCE(v_item->>'talla_snapshot', 'Única'),
      v_qty,
      v_item->>'tipo_precio',
      (v_item->>'precio_unitario')::NUMERIC,
      COALESCE((v_item->>'costo_unitario_snapshot')::NUMERIC, v_prod.costo_compra),
      COALESCE((v_item->>'descuento')::NUMERIC, 0),
      (v_item->>'subtotal')::NUMERIC
    );

    INSERT INTO movimientos_inventario (producto_id, tipo, cantidad_delta, motivo, usuario_id, referencia_id)
    VALUES (v_prod.id, 'VENTA_TIENDA', -v_qty, 'Ticket ' || (p_venta->>'numero_ticket'), (p_venta->>'usuario_id')::UUID, v_venta_id::TEXT);
  END LOOP;

  IF v_turno_id IS NOT NULL THEN
    UPDATE turnos_caja
    SET efectivo_esperado = efectivo_esperado + COALESCE((p_venta->>'monto_efectivo')::NUMERIC, 0),
        tarjeta_esperado = tarjeta_esperado + COALESCE((p_venta->>'monto_tarjeta')::NUMERIC, 0),
        transferencia_esperado = transferencia_esperado + COALESCE((p_venta->>'monto_transferencia')::NUMERIC, 0)
    WHERE id = v_turno_id AND estado = 'ABIERTO';
  END IF;

  IF v_vale_code IS NOT NULL AND v_monto_vale > 0 THEN
    UPDATE devoluciones_vales
    SET saldo_disponible = GREATEST(0, saldo_disponible - v_monto_vale)
    WHERE codigo_vale = v_vale_code;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION rpc_anular_venta_atomica(p_venta_id UUID, p_admin_id UUID, p_motivo TEXT)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_venta RECORD;
  v_item RECORD;
BEGIN
  SELECT * INTO v_venta FROM ventas WHERE id = p_venta_id FOR UPDATE;
  IF NOT FOUND OR v_venta.estado = 'ANULADA' THEN
    RAISE EXCEPTION 'La venta no existe o ya fue anulada.';
  END IF;

  UPDATE ventas SET estado = 'ANULADA' WHERE id = p_venta_id;

  FOR v_item IN SELECT * FROM venta_items WHERE venta_id = p_venta_id
  LOOP
    UPDATE productos
    SET stock_total = stock_total + v_item.cantidad,
        updated_at = NOW()
    WHERE id = v_item.producto_id;

    INSERT INTO movimientos_inventario (producto_id, tipo, cantidad_delta, motivo, usuario_id, referencia_id)
    VALUES (v_item.producto_id, 'ANULACION_VENTA', v_item.cantidad, p_motivo, p_admin_id, p_venta_id::TEXT);
  END LOOP;

  IF v_venta.turno_caja_id IS NOT NULL THEN
    UPDATE turnos_caja
    SET efectivo_esperado = GREATEST(0, efectivo_esperado - v_venta.monto_efectivo),
        tarjeta_esperado = GREATEST(0, tarjeta_esperado - v_venta.monto_tarjeta),
        transferencia_esperado = GREATEST(0, transferencia_esperado - v_venta.monto_transferencia)
    WHERE id = v_venta.turno_caja_id AND estado = 'ABIERTO';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION rpc_crear_pedido_tiktok(p_pedido jsonb, p_items jsonb)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_item jsonb;
  v_prod RECORD;
  v_qty INT;
  v_pedido_id UUID := (p_pedido->>'id')::UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM pedidos_tiktok WHERE id = v_pedido_id) THEN
    RETURN;
  END IF;

  INSERT INTO pedidos_tiktok (
    id, numero_pedido, cliente_id, creado_por, estado_pago, monto_abonado,
    referencia_pago, estado_envio, tipo_entrega, empresa_envio, costo_envio,
    subtotal_productos, total_pedido, notas, fecha_limite_apartado, created_at, updated_at
  ) VALUES (
    v_pedido_id,
    p_pedido->>'numero_pedido',
    (p_pedido->>'cliente_id')::UUID,
    (p_pedido->>'creado_por')::UUID,
    p_pedido->>'estado_pago',
    COALESCE((p_pedido->>'monto_abonado')::NUMERIC, 0),
    NULLIF(p_pedido->>'referencia_pago', ''),
    'APARTADO',
    p_pedido->>'tipo_entrega',
    COALESCE(p_pedido->>'empresa_envio', ''),
    COALESCE((p_pedido->>'costo_envio')::NUMERIC, 0),
    (p_pedido->>'subtotal_productos')::NUMERIC,
    (p_pedido->>'total_pedido')::NUMERIC,
    COALESCE(p_pedido->>'notas', ''),
    NULLIF(p_pedido->>'fecha_limite_apartado', '')::TIMESTAMPTZ,
    COALESCE((p_pedido->>'created_at')::TIMESTAMPTZ, NOW()),
    NOW()
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'cantidad')::INT;
    SELECT * INTO v_prod FROM productos WHERE id = (v_item->>'producto_id')::UUID FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Prenda no encontrada.';
    END IF;
    IF v_prod.stock_disponible < v_qty THEN
      RAISE EXCEPTION 'Stock insuficiente para "%": disponible %, solicitado %', v_prod.nombre, v_prod.stock_disponible, v_qty;
    END IF;

    UPDATE productos
    SET stock_reservado = stock_reservado + v_qty,
        updated_at = NOW()
    WHERE id = v_prod.id;

    INSERT INTO pedido_items (
      id, pedido_id, producto_id, codigo_snapshot, nombre_snapshot,
      talla_snapshot, cantidad, precio_unitario, subtotal
    ) VALUES (
      (v_item->>'id')::UUID,
      v_pedido_id,
      v_prod.id,
      v_item->>'codigo_snapshot',
      v_item->>'nombre_snapshot',
      COALESCE(v_item->>'talla_snapshot', 'Única'),
      v_qty,
      (v_item->>'precio_unitario')::NUMERIC,
      (v_item->>'subtotal')::NUMERIC
    );

    INSERT INTO movimientos_inventario (producto_id, tipo, cantidad_delta, motivo, usuario_id, referencia_id)
    VALUES (v_prod.id, 'RESERVA_TIKTOK', -v_qty, 'Pedido ' || (p_pedido->>'numero_pedido'), (p_pedido->>'creado_por')::UUID, v_pedido_id::TEXT);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION rpc_cancelar_pedido_tiktok(p_pedido_id UUID, p_usuario_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_pedido RECORD;
  v_item RECORD;
BEGIN
  SELECT * INTO v_pedido FROM pedidos_tiktok WHERE id = p_pedido_id FOR UPDATE;
  IF NOT FOUND OR v_pedido.estado_envio = 'CANCELADO' OR v_pedido.venta_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido no se puede cancelar porque ya fue entregado/facturado o ya está cancelado.';
  END IF;

  UPDATE pedidos_tiktok
  SET estado_envio = 'CANCELADO',
      updated_at = NOW()
  WHERE id = p_pedido_id;

  FOR v_item IN SELECT * FROM pedido_items WHERE pedido_id = p_pedido_id
  LOOP
    UPDATE productos
    SET stock_reservado = GREATEST(0, stock_reservado - v_item.cantidad),
        updated_at = NOW()
    WHERE id = v_item.producto_id;

    INSERT INTO movimientos_inventario (producto_id, tipo, cantidad_delta, motivo, usuario_id, referencia_id)
    VALUES (v_item.producto_id, 'LIBERACION_CANCELADA', v_item.cantidad, 'Cancelación ' || v_pedido.numero_pedido, p_usuario_id, p_pedido_id::TEXT);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION rpc_completar_pedido_como_venta(
  p_pedido_id UUID,
  p_usuario_id UUID,
  p_turno_id UUID,
  p_metodo_pago TEXT,
  p_referencia TEXT
)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_pedido RECORD;
  v_item RECORD;
  v_prod RECORD;
  v_venta_id UUID := gen_random_uuid();
  v_ticket TEXT := 'T-' || UPPER(SUBSTRING(v_venta_id::TEXT, 1, 7));
  v_efectivo NUMERIC := 0;
  v_tarjeta NUMERIC := 0;
  v_transfer NUMERIC := 0;
BEGIN
  SELECT * INTO v_pedido FROM pedidos_tiktok WHERE id = p_pedido_id FOR UPDATE;
  IF NOT FOUND OR v_pedido.venta_id IS NOT NULL OR v_pedido.estado_envio = 'CANCELADO' THEN
    RAISE EXCEPTION 'Pedido no disponible para facturar.';
  END IF;

  IF p_metodo_pago = 'EFECTIVO' THEN v_efectivo := v_pedido.total_pedido;
  ELSIF p_metodo_pago = 'TARJETA' THEN v_tarjeta := v_pedido.total_pedido;
  ELSE v_transfer := v_pedido.total_pedido;
  END IF;

  INSERT INTO ventas (
    id, numero_ticket, canal, cliente_id, usuario_id, turno_caja_id,
    subtotal, descuento_total, itbis_total, costo_envio, total,
    metodo_pago, monto_efectivo, monto_tarjeta, monto_transferencia,
    referencia_transferencia, estado, tipo_comprobante
  ) VALUES (
    v_venta_id, v_ticket, 'TIKTOK_ENVIO', v_pedido.cliente_id, p_usuario_id, p_turno_id,
    v_pedido.subtotal_productos, 0, 0, v_pedido.costo_envio, v_pedido.total_pedido,
    p_metodo_pago, v_efectivo, v_tarjeta, v_transfer,
    p_referencia, 'COMPLETADA', 'INT'
  );

  FOR v_item IN SELECT * FROM pedido_items WHERE pedido_id = p_pedido_id
  LOOP
    SELECT * INTO v_prod FROM productos WHERE id = v_item.producto_id FOR UPDATE;
    UPDATE productos
    SET stock_reservado = GREATEST(0, stock_reservado - v_item.cantidad),
        stock_total = GREATEST(0, stock_total - v_item.cantidad),
        updated_at = NOW()
    WHERE id = v_item.producto_id;

    INSERT INTO venta_items (
      venta_id, producto_id, codigo_snapshot, nombre_snapshot, talla_snapshot,
      cantidad, tipo_precio, precio_unitario, costo_unitario_snapshot, descuento, subtotal
    ) VALUES (
      v_venta_id, v_item.producto_id, v_item.codigo_snapshot, v_item.nombre_snapshot, v_item.talla_snapshot,
      v_item.cantidad, 'DETALLE', v_item.precio_unitario, COALESCE(v_prod.costo_compra, 0), 0, v_item.subtotal
    );
  END LOOP;

  IF p_turno_id IS NOT NULL THEN
    UPDATE turnos_caja
    SET efectivo_esperado = efectivo_esperado + v_efectivo,
        tarjeta_esperado = tarjeta_esperado + v_tarjeta,
        transferencia_esperado = transferencia_esperado + v_transfer
    WHERE id = p_turno_id AND estado = 'ABIERTO';
  END IF;

  UPDATE pedidos_tiktok
  SET estado_pago = 'PAGADO',
      monto_abonado = total_pedido,
      estado_envio = CASE WHEN estado_envio = 'APARTADO' THEN 'EMPACADO' ELSE estado_envio END,
      venta_id = v_venta_id,
      updated_at = NOW()
  WHERE id = p_pedido_id;

  RETURN jsonb_build_object(
    'venta', (SELECT row_to_json(v) FROM ventas v WHERE v.id = v_venta_id),
    'pedido', (SELECT row_to_json(p) FROM pedidos_tiktok p WHERE p.id = p_pedido_id)
  );
END;
$$;

-- Habilitar Realtime para sincronizar Caja PC <-> Celulares TikTok al instante
ALTER PUBLICATION supabase_realtime ADD TABLE tienda_config, usuarios, categorias, productos, clientes, pedidos_tiktok, ventas, devoluciones_vales;
