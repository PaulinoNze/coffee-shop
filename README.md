# Coffee Shop

Tienda de cafetería con frontend oscuro/dorado (HTML, CSS, JS), API Node.js + Express, MySQL y panel de administración.

## Requisitos
Node.js 18+ y MySQL 8+ (o MariaDB 10.5+).

## Pasos
1. Importa la base de datos:
   `mysql -u root -p < database.sql`
2. Copia la configuración: `cp .env.example .env` y edita `DB_PASSWORD`, `JWT_SECRET`, `ADMIN_EMAIL` y `ADMIN_PASSWORD`.
3. Instala dependencias: `npm install`
4. Arranca: `npm start`
5. Abre http://localhost:3000 (tienda) y http://localhost:3000/admin.html (panel).

El administrador se crea solo en el primer arranque con `ADMIN_EMAIL` y `ADMIN_PASSWORD` (la contraseña se guarda con bcrypt).

## API
- `GET /api/products?category=menu|product`, `POST/PUT/DELETE /api/products[/:id]` (admin; acepta subida de imagen)
- `POST /api/orders` (calcula precios y descuenta stock en el servidor), `GET/PUT /api/orders` (admin)
- `POST /api/contacts`, `GET/DELETE /api/contacts` (admin)
- `GET /api/reviews`, `GET /api/blogs`, `POST /api/auth/login`, `GET /api/admin/stats`

## Notas
- Reseñas y blogs se leen de la base de datos (datos semilla); aún no tienen CRUD en el panel.
- Antes de publicar en internet: usa HTTPS, un `JWT_SECRET` largo y cambia la contraseña de admin.
