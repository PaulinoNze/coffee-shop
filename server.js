require('dotenv').config();
const express=require('express'),mysql=require('mysql2/promise'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),multer=require('multer'),path=require('path'),fs=require('fs');
const {PORT=3000,DB_HOST='localhost',DB_USER='root',DB_PASSWORD='',DB_NAME='coffee_shop',JWT_SECRET,ADMIN_EMAIL,ADMIN_PASSWORD}=process.env;
if(!JWT_SECRET)throw new Error('Falta JWT_SECRET en .env');
const db=mysql.createPool({host:DB_HOST,user:DB_USER,password:DB_PASSWORD,database:DB_NAME,connectionLimit:10});
fs.mkdirSync('public/uploads',{recursive:true});
const up=multer({storage:multer.diskStorage({destination:'public/uploads',filename:(r,f,cb)=>cb(null,Date.now()+path.extname(f.originalname).toLowerCase())}),limits:{fileSize:2e6},fileFilter:(r,f,cb)=>cb(null,/^image\/(jpe?g|png|webp)$/.test(f.mimetype))});
const app=express();app.use(express.json());app.use(express.static('public'));
const wrap=f=>(q,s,n)=>f(q,s,n).catch(e=>{console.error(e);s.status(500).json({error:'Error del servidor'})});
const auth=(q,s,n)=>{try{q.admin=jwt.verify((q.headers.authorization||'').slice(7),JWT_SECRET);n()}catch{s.status(401).json({error:'No autorizado'})}};
const bad=(s,m)=>s.status(400).json({error:m});
const emailOk=e=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e||'');

// Auth (con límite simple de intentos por IP)
const tries={};
app.post('/api/auth/login',wrap(async(q,s)=>{
  const k=q.ip,t=tries[k]=(tries[k]||[]).filter(x=>Date.now()-x<9e5);
  if(t.length>=8)return s.status(429).json({error:'Demasiados intentos. Espera 15 minutos.'});
  const [[a]]=await db.query('SELECT * FROM admins WHERE email=?',[q.body.email||'']);
  if(!a||!(await bcrypt.compare(q.body.password||'',a.password_hash))){t.push(Date.now());return s.status(401).json({error:'Credenciales incorrectas'})}
  s.json({token:jwt.sign({id:a.id,email:a.email},JWT_SECRET,{expiresIn:'8h'})});
}));

// Productos
const parse=(b,file,old)=>{
  const name=(b.name||'').trim(),price=Number(b.price),sale=b.sale_price===''||b.sale_price==null?null:Number(b.sale_price),stock=parseInt(b.stock||0,10);
  if(!name||!['menu','product'].includes(b.category)||!(price>=0)||(sale!==null&&!(sale>=0))||!(stock>=0))return null;
  return [name,b.category,(b.components||'').trim().slice(0,220)||null,b.description||'',price,sale,stock,file?'/uploads/'+file.filename:(b.image_url||old||null),b.active==='0'?0:1,b.featured==='1'?1:0];
};
app.get('/api/products',wrap(async(q,s)=>{
  const c=['menu','product'].includes(q.query.category)?q.query.category:null;
  const [r]=await db.query('SELECT * FROM products WHERE active=1'+(c?' AND category=?':'')+' ORDER BY featured DESC,id DESC',c?[c]:[]);s.json(r);
}));
app.get('/api/admin/products',auth,wrap(async(q,s)=>s.json((await db.query('SELECT * FROM products ORDER BY id DESC'))[0])));
app.post('/api/products',auth,up.single('image'),wrap(async(q,s)=>{
  const f=parse(q.body,q.file);if(!f)return bad(s,'Datos de producto inválidos');
  const [r]=await db.query('INSERT INTO products(name,category,components,description,price,sale_price,stock,image_url,active,featured) VALUES(?)',[f]);s.status(201).json({id:r.insertId});
}));
app.put('/api/products/:id',auth,up.single('image'),wrap(async(q,s)=>{
  const [[o]]=await db.query('SELECT image_url FROM products WHERE id=?',[q.params.id]);if(!o)return s.status(404).json({error:'No existe'});
  const f=parse(q.body,q.file,o.image_url);if(!f)return bad(s,'Datos de producto inválidos');
  await db.query('UPDATE products SET name=?,category=?,components=?,description=?,price=?,sale_price=?,stock=?,image_url=?,active=?,featured=? WHERE id=?',[...f,q.params.id]);s.json({ok:true});
}));
app.delete('/api/products/:id',auth,wrap(async(q,s)=>{await db.query('DELETE FROM products WHERE id=?',[q.params.id]);s.json({ok:true})}));

// Contenido público y gestión de blogs
app.get('/api/reviews',wrap(async(q,s)=>s.json((await db.query('SELECT * FROM reviews ORDER BY id'))[0])));
app.get('/api/blogs',wrap(async(q,s)=>s.json((await db.query('SELECT * FROM blogs ORDER BY published_at DESC,id DESC'))[0])));
const parseBlog=(b,file,old)=>{
  const title=(b.title||'').trim(),excerpt=(b.excerpt||'').trim();
  if(!title||!excerpt)return null;
  const pub=(b.published_at||'').slice(0,10)||new Date().toISOString().slice(0,10);
  return [title,excerpt,(b.content||'').trim()||null,file?'/uploads/'+file.filename:(b.image_url||old||null),(b.author||'admin').trim().slice(0,60)||'admin',pub];
};
app.post('/api/blogs',auth,up.single('image'),wrap(async(q,s)=>{
  const f=parseBlog(q.body,q.file);if(!f)return bad(s,'Título y resumen son obligatorios');
  const [r]=await db.query('INSERT INTO blogs(title,excerpt,content,image_url,author,published_at) VALUES(?)',[f]);s.status(201).json({id:r.insertId});
}));
app.put('/api/blogs/:id',auth,up.single('image'),wrap(async(q,s)=>{
  const [[o]]=await db.query('SELECT image_url FROM blogs WHERE id=?',[q.params.id]);if(!o)return s.status(404).json({error:'No existe'});
  const f=parseBlog(q.body,q.file,o.image_url);if(!f)return bad(s,'Título y resumen son obligatorios');
  await db.query('UPDATE blogs SET title=?,excerpt=?,content=?,image_url=?,author=?,published_at=? WHERE id=?',[...f,q.params.id]);s.json({ok:true});
}));
app.delete('/api/blogs/:id',auth,wrap(async(q,s)=>{await db.query('DELETE FROM blogs WHERE id=?',[q.params.id]);s.json({ok:true})}));

// Contacto
app.post('/api/contacts',wrap(async(q,s)=>{
  const {name,email,phone}=q.body;if(!name||!name.trim()||!emailOk(email))return bad(s,'Nombre y correo válidos son obligatorios');
  await db.query('INSERT INTO contacts(name,email,phone) VALUES(?,?,?)',[name.trim().slice(0,100),email,(phone||'').slice(0,30)]);s.status(201).json({ok:true});
}));
app.get('/api/contacts',auth,wrap(async(q,s)=>s.json((await db.query('SELECT * FROM contacts ORDER BY id DESC'))[0])));
app.delete('/api/contacts/:id',auth,wrap(async(q,s)=>{await db.query('DELETE FROM contacts WHERE id=?',[q.params.id]);s.json({ok:true})}));

// Pedidos: el precio se calcula en el servidor y el stock se descuenta en una transacción
app.post('/api/orders',wrap(async(q,s)=>{
  const {customer_name,email,phone,items}=q.body;
  if(!customer_name||!emailOk(email)||!Array.isArray(items)||!items.length)return bad(s,'Datos de pedido inválidos');
  const c=await db.getConnection();
  try{
    await c.beginTransaction();let total=0;const rows=[];
    for(const it of items){
      const qty=parseInt(it.qty,10),[[p]]=await c.query('SELECT * FROM products WHERE id=? AND active=1 FOR UPDATE',[it.id]);
      if(!p||!(qty>0))throw Object.assign(new Error('Producto no disponible'),{user:1});
      if(p.stock<qty)throw Object.assign(new Error('Stock insuficiente de '+p.name),{user:1});
      const u=Number(p.sale_price??p.price);total+=u*qty;rows.push([p.id,p.name,u,qty]);
      await c.query('UPDATE products SET stock=stock-? WHERE id=?',[qty,p.id]);
    }
    const [o]=await c.query('INSERT INTO orders(customer_name,email,phone,total) VALUES(?,?,?,?)',[customer_name.slice(0,100),email,(phone||'').slice(0,30),total]);
    for(const r of rows)await c.query('INSERT INTO order_items(order_id,product_id,name,unit_price,qty) VALUES(?,?,?,?,?)',[o.insertId,...r]);
    await c.commit();s.status(201).json({id:o.insertId,total});
  }catch(e){await c.rollback();if(e.user)return bad(s,e.message);throw e}finally{c.release()}
}));
app.get('/api/orders',auth,wrap(async(q,s)=>s.json((await db.query('SELECT o.*,GROUP_CONCAT(CONCAT(i.qty,"x ",i.name) SEPARATOR ", ") items FROM orders o LEFT JOIN order_items i ON i.order_id=o.id GROUP BY o.id ORDER BY o.id DESC'))[0])));
app.put('/api/orders/:id',auth,wrap(async(q,s)=>{
  if(!['pending','done','cancelled'].includes(q.body.status))return bad(s,'Estado inválido');
  await db.query('UPDATE orders SET status=? WHERE id=?',[q.body.status,q.params.id]);s.json({ok:true});
}));
app.get('/api/admin/stats',auth,wrap(async(q,s)=>{
  const [[a]]=await db.query('SELECT COUNT(*) products,SUM(stock<=5) low FROM products');
  const [[b]]=await db.query('SELECT COUNT(*) orders,COALESCE(SUM(total),0) revenue FROM orders WHERE status<>"cancelled"');
  const [[c]]=await db.query('SELECT COUNT(*) contacts FROM contacts');s.json({...a,...b,...c});
}));

app.use((e,q,s,n)=>s.status(400).json({error:e.message}));
(async()=>{
  await db.query('SELECT 1');
  if(!(await db.query("SHOW COLUMNS FROM products LIKE 'components'"))[0].length)await db.query('ALTER TABLE products ADD COLUMN components VARCHAR(220) NULL AFTER category');
  if(!(await db.query("SHOW COLUMNS FROM blogs LIKE 'content'"))[0].length)await db.query('ALTER TABLE blogs ADD COLUMN content TEXT NULL AFTER excerpt');
  if(ADMIN_EMAIL&&ADMIN_PASSWORD){const [[a]]=await db.query('SELECT id FROM admins WHERE email=?',[ADMIN_EMAIL]);
    if(!a){await db.query('INSERT INTO admins(email,password_hash) VALUES(?,?)',[ADMIN_EMAIL,await bcrypt.hash(ADMIN_PASSWORD,12)]);console.log('Admin creado:',ADMIN_EMAIL)}}
  app.listen(PORT,()=>console.log('Coffee Shop en http://localhost:'+PORT));
})().catch(e=>{console.error('No se pudo conectar a MySQL:',e.message);process.exit(1)});
