// Tech IT - site vitrine relié à Azure SQL Database (TP final Azure)
// Chaîne de connexion "TechItDb" lue dans les variables d'environnement d'App Service
// (Variables d'environnement > Chaînes de connexion, type SQLAzure).
const express = require('express');
const path = require('path');
const sql = require('mssql');

const app = express();
const port = process.env.PORT || 3000;

const connStr =
  process.env.SQLAZURECONNSTR_TechItDb ||
  process.env.SQLCONNSTR_TechItDb ||
  process.env.TECHIT_DB;

const REGION = process.env.REGION_NAME || 'Sweden Central';
const APP_NAME = process.env.WEBSITE_SITE_NAME || 'app-techit-web-af';

let poolPromise = null;
function getPool() {
  if (!connStr) {
    return Promise.reject(new Error("Chaîne de connexion 'TechItDb' absente des variables d'environnement."));
  }
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(connStr).connect().catch((err) => {
      poolPromise = null; // nouvelle tentative à la prochaine requête
      throw err;
    });
  }
  return poolPromise;
}

function dbError(res, err) {
  console.error('Erreur SQL :', err.message);
  res.status(503).json({
    error: 'La base de données ne répond pas. Si elle était en pause (offre gratuite), elle redémarre : réessayez dans une minute.',
    detail: err.message,
  });
}

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

// Chiffres clés + latence de la requête SQL
app.get('/api/stats', async (req, res) => {
  const start = Date.now();
  try {
    const pool = await getPool();
    const r = await pool.request().query(`
      SELECT
        (SELECT COUNT(*) FROM SalesLT.Customer)         AS clients,
        (SELECT COUNT(*) FROM SalesLT.Product)          AS produits,
        (SELECT COUNT(*) FROM SalesLT.SalesOrderHeader) AS commandes,
        (SELECT COUNT(DISTINCT CompanyName) FROM SalesLT.Customer) AS entreprises;`);
    res.json({ ...r.recordset[0], dbMs: Date.now() - start, region: REGION, app: APP_NAME, db: 'sqldb-techit-clients' });
  } catch (err) {
    dbError(res, err);
  }
});

// Annuaire clients : recherche paramétrée (pas d'injection SQL possible)
app.get('/api/clients', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
  const start = Date.now();
  try {
    const pool = await getPool();
    const where = `WHERE @q = '' OR c.CompanyName LIKE @like OR c.FirstName LIKE @like OR c.LastName LIKE @like`;
    const request = () => pool.request()
      .input('q', sql.NVarChar(60), q)
      .input('like', sql.NVarChar(64), `%${q}%`)
      .input('offset', sql.Int, offset)
      .input('limit', sql.Int, limit);
    const total = await request().query(`SELECT COUNT(*) AS n FROM SalesLT.Customer c ${where};`);
    const items = await request().query(`
      SELECT c.CustomerID AS id, c.FirstName AS prenom, c.LastName AS nom,
             c.CompanyName AS entreprise, c.Phone AS telephone
      FROM SalesLT.Customer c ${where}
      ORDER BY c.CompanyName, c.CustomerID
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;`);
    res.json({ total: total.recordset[0].n, offset, limit, items: items.recordset, dbMs: Date.now() - start });
  } catch (err) {
    dbError(res, err);
  }
});

// Point de contrôle (démo et supervision)
app.get(['/health', '/api/health'], async (req, res) => {
  const start = Date.now();
  try {
    const pool = await getPool();
    await pool.request().query('SELECT 1 AS ok;');
    res.json({ app: 'ok', db: 'ok', latenceMs: Date.now() - start });
  } catch (err) {
    res.status(503).json({ app: 'ok', db: 'erreur', detail: err.message });
  }
});

// Route volontairement en erreur pour tester l'alerte "Http 5xx"
app.get('/test-500', (req, res) => {
  res.status(500).send("Erreur 500 volontaire (test de l'alerte Azure Monitor).");
});

app.listen(port, () => console.log(`Tech IT web en écoute sur le port ${port}`));
