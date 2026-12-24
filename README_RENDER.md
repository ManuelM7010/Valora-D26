# Valora — Guía de Configuración y Despliegue en Render.com

## 1. Variables de entorno (solo claves públicas)
En local (`.env`) y en Render Static Site (`Environment`), configura únicamente:

```env
VITE_SUPABASE_URL="https://TU-PROYECTO.supabase.co"
VITE_SUPABASE_ANON_KEY="TU_SUPABASE_ANON_KEY"
```

> Nunca expongas `service_role` ni credenciales privadas en el frontend.

## 2. Despliegue en Render.com (Static Site)
Puedes desplegar automáticamente usando `render.yaml` o creando un **Static Site** manual:

1. Sube este proyecto a un repositorio en GitHub / GitLab.
2. En Render.com, selecciona **New + → Static Site** (o **Blueprint** para leer `render.yaml`).
3. Configura:
   - **Build Command:** `npm install && npm run build`
   - **Publish Directory:** `dist`
4. En **Redirects/Rewrites**, agrega:
   - **Source:** `/*`
   - **Destination:** `/index.html`
   - **Action:** `Rewrite`
   *(También incluido en `public/_redirects` y `render.yaml`.)*
5. Agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en **Environment** y ejecuta **Manual Deploy**.

## 3. Supabase Auth
1. En tu proyecto Supabase, abre **Authentication → URL Configuration**.
2. Agrega la URL pública de Render (ej. `https://valora-app.onrender.com`) en **Site URL** y **Redirect URLs**.
3. Asegúrate de que las 10 tablas (`accounts`, `credit_cards`, `savings_accounts`, `categories`, `budgets`, `item_budgets`, `commitments`, `transactions`, `monthly_closes`, `app_settings`) tengan RLS activo por `user_id = auth.uid()`.

## 4. Integración futura con servidor MCP externo
Un servidor MCP externo puede insertar en `transactions` usando:
- `status = 'borrador'`
- `amount_cents` como entero (`BIGINT`)
- `external_ref` único por usuario (idempotencia)
- `origin` (ej. `'mcp_whatsapp'`, `'mcp_correo'`)

Todos esos registros aparecerán automáticamente en la **Bandeja de borradores** para revisión humana (editar, aprobar o descartar).
