# D'Yazlin Variedades — Sistema POS, Inventario y Pedidos TikTok

Sistema híbrido **Offline-First** (PC Windows en tienda) + **Nube en Tiempo Real** (PWA móvil para TikTok Live, envíos y dueños) con costo inicial **$0/mes**.

## Estructura del Proyecto
- `packages/shared`: Lógica de negocio, tarifas Detalle/Por Mayor, cálculo de cuadre, plantillas ESC/POS (`80mm` + gaveta `RJ11`) y TSPL (`1.25" × 1.00"` stickers).
- `packages/ui`: Pantallas React compartidas (`Caja`, `Pedidos TikTok`, `Inventario & Lotes`, `Cambios/Vales`, `Cuadre de Caja`, `Reportes y Ajustes`).
- `apps/desktop`: Aplicación de escritorio Windows (**Electron + SQLite local + SyncEngine + Auto-Updater 1 clic**).
- `apps/web`: Aplicación Web / **PWA instalable en celulares** conectada a Supabase.
- `supabase/`: Migraciones SQL (`0001_initial_schema.sql`, `0002_rpc_search_path_and_fk_indexes.sql`) y datos iniciales (`seed.sql`).

## Usuarios y PINs iniciales (Cámbialos en Configuración)
| Perfil | Usuario | PIN inicial | Rol |
| :--- | :--- | :---: | :--- |
| Dueña | `duena` | `1234` | `ADMIN` |
| Socio | `socio` | `1234` | `ADMIN` |
| Asistente Caja | `caja1` | `0001` | `CAJERA` |
| Asistente TikTok | `tiktok1` | `0002` | `TIKTOK` |

---

## Cómo Conectar la Nube Gratis (Supabase)

1. Crea un proyecto gratuito en [supabase.com](https://supabase.com) (región cercana ej. `East US`).
2. Ejecuta las migraciones de `supabase/migrations/` en **SQL Editor** en orden (`0001_initial_schema.sql` y `0002_rpc_search_path_and_fk_indexes.sql`).
3. Ejecuta `supabase/seed.sql` para cargar la configuración de tienda, usuarios y categorías iniciales.
4. Ve a **Project Settings → API Keys** y copia:
   - `Project URL`
   - `Publishable key` (o `anon` `public` — **nunca** `Secret` / `service_role`)
5. Crea `apps/desktop/.env` (copiando `apps/desktop/.env.example`) y `apps/web/.env` (copiando `apps/web/.env.example`) con esas credenciales. *(Los `.env` están excluidos de Git en `.gitignore`).*

---

## Comandos de Desarrollo y Empaquetado (con `corepack pnpm`)

```bash
# Instalar dependencias del monorepo
corepack pnpm install

# Correr pruebas unitarias
corepack pnpm test

# Verificar tipos TypeScript en todos los paquetes
corepack pnpm typecheck

# Abrir App de Escritorio Windows en desarrollo
corepack pnpm dev:desktop

# Abrir Web Móvil (PWA) en desarrollo
corepack pnpm dev:web

# Generar instalador .exe de Windows (queda en apps/desktop/release/)
corepack pnpm package:win
```

## Actualizaciones Futuras (Fotos y DGII e-CF)
- El bloque `publish` en `apps/desktop/package.json` apunta al repositorio `diaurys17/dyazlin-pos`.
- Como este repositorio es **privado**, el instalador `.exe` generado con `corepack pnpm package:win` se puede instalar/actualizar directo en la PC de la tienda; si más adelante deseas actualizaciones remotas automáticas en 1 clic sin exponer el código fuente, publica únicamente los binarios `.exe` en un repositorio separado de solo releases o configura un feed privado.
