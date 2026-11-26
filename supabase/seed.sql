-- ============================================================================
-- D'YAZLIN VARIEDADES — Datos iniciales (Seed)
-- Solo 2 usuarios fundamentales iniciales (Admin protegido + Cajero).
-- El Admin puede crear, editar, suspender o eliminar usuarios y roles desde Ajustes.
-- ============================================================================

INSERT INTO tienda_config (id, nombre_tienda, eslogan, direccion)
VALUES ('default', 'D''YAZLIN VARIEDADES', 'Moda, Estilo y Variedades', 'Santiago de los Caballeros, RD')
ON CONFLICT (id) DO NOTHING;

INSERT INTO usuarios (id, nombre, username, pin_caja, rol, activo, es_protegido)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'Administradora', 'duena', '1234', 'ADMIN', TRUE, TRUE),
  ('33333333-3333-3333-3333-333333333333', 'Cajero', 'caja1', '0001', 'CAJERA', TRUE, FALSE)
ON CONFLICT (username) DO NOTHING;

INSERT INTO categorias (id, nombre, prefijo_sku)
VALUES
  ('aaaa1111-1111-1111-1111-111111111111', 'Blusas y Tops', 'BLU'),
  ('aaaa2222-2222-2222-2222-222222222222', 'Jeans y Pantalones', 'JEA'),
  ('aaaa3333-3333-3333-3333-333333333333', 'Vestidos', 'VES'),
  ('aaaa4444-4444-4444-4444-444444444444', 'Conjuntos', 'CON'),
  ('aaaa5555-5555-5555-5555-555555555555', 'Carteras y Accesorios', 'ACC'),
  ('aaaa6666-6666-6666-6666-666666666666', 'Ropa Variada / Paca', 'VAR')
ON CONFLICT (nombre) DO NOTHING;
