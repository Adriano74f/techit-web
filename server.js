// Site vitrine Tech IT - TP final Azure
// Lit la chaîne de connexion "TechItDb" définie dans App Service
// (Variables d'environnement > Chaînes de connexion, type SQLAzure).
const express = require('express');
const sql = require('mssql');

const app = express();
const port = process.env.PORT || 3000;

// App Service expose une chaîne de connexion de type SQLAzure sous le nom
// SQLAZURECONNSTR_<nom>. TECHIT_DB sert pour un test en local.
const connStr =
  process.env.SQLAZURECONNSTR_TechItDb ||
  process.env.SQLCONNSTR_TechItDb ||
  process.env.TECHIT_DB;

let poolPromise = null;

function getPool() {
  if (!connStr) {
    return Promise.reject(new Error("Chaîne de connexion 'TechItDb' absente des variables d'environnement."));
  }
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(connStr).connect().catch((err) => {
      poolPromise = null; // on réessaiera à la prochaine requête
      throw err;
    });
  }
  return poolPromise;
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadData() {
  const pool = await getPool();
  const stats = await pool.request().query(`
    SELECT
      (SELECT COUNT(*) FROM SalesLT.Customer)         AS NbClients,
      (SELECT COUNT(*) FROM SalesLT.Product)          AS NbProduits,
      (SELECT COUNT(*) FROM SalesLT.SalesOrderHeader) AS NbCommandes;`);
  const clients = await pool.request().query(`
    SELECT TOP 10 CustomerID, FirstName, LastName, CompanyName
    FROM SalesLT.Customer
    ORDER BY CustomerID;`);
  return { stats: stats.recordset[0], clients: clients.recordset };
}

function page({ stats, clients, error, ms }) {
  const statut = error
    ? `<span class="ko">Base de données injoignable</span>`
    : `<span class="ok">Connecté à Azure SQL (${ms} ms)</span>`;

  const contenu = error
    ? `<p class="erreur">${esc(error)}</p>
       <p>Si la base gratuite était en pause, elle redémarre : rafraîchissez la page dans une minute.</p>`
    : `<div class="cartes">
         <div class="carte"><b>${stats.NbClients}</b><span>clients</span></div>
         <div class="carte"><b>${stats.NbProduits}</b><span>produits</span></div>
         <div class="carte"><b>${stats.NbCommandes}</b><span>commandes</span></div>
       </div>
       <table>
         <thead><tr><th>ID</th><th>Prénom</th><th>Nom</th><th>Entreprise</th></tr></thead>
         <tbody>
           ${clients.map((c) => `<tr><td>${esc(c.CustomerID)}</td><td>${esc(c.FirstName)}</td><td>${esc(c.LastName)}</td><td>${esc(c.CompanyName)}</td></tr>`).join('')}
         </tbody>
       </table>`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tech IT - Services numériques</title>
<style>
  body { margin: 0; font-family: Segoe UI, Arial, sans-serif; color: #1b1b1f; background: #f4f6fb; }
  header { background: #0b2a5b; color: #fff; padding: 48px 24px; text-align: center; }
  header h1 { margin: 0 0 8px; font-size: 2.2rem; }
  header p { margin: 0; opacity: .85; }
  main { max-width: 960px; margin: 0 auto; padding: 32px 24px; }
  .services { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 40px; }
  .services div, .carte { background: #fff; border-radius: 10px; padding: 20px; box-shadow: 0 1px 4px rgba(0,0,0,.08); }
  .services h3 { margin-top: 0; color: #0b2a5b; }
  h2 { color: #0b2a5b; }
  .cartes { display: flex; gap: 16px; flex-wrap: wrap; margin: 16px 0 24px; }
  .carte { flex: 1; min-width: 140px; text-align: center; }
  .carte b { display: block; font-size: 1.8rem; color: #0b2a5b; }
  table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 10px; overflow: hidden; }
  th, td { padding: 10px 12px; text-align: left; border-bottom: 1px solid #e6e8ef; }
  th { background: #e9eef8; }
  .ok { color: #0a7a33; font-weight: 600; }
  .ko, .erreur { color: #b00020; font-weight: 600; }
  footer { text-align: center; padding: 24px; color: #666; font-size: .85rem; }
</style>
</head>
<body>
<header>
  <h1>Tech IT</h1>
  <p>Entreprise de services numériques - infrastructure migrée sur Microsoft Azure</p>
</header>
<main>
  <section class="services">
    <div><h3>Infogérance</h3><p>Supervision et maintenance de vos systèmes 24/7.</p></div>
    <div><h3>Cloud &amp; migration</h3><p>Migration de vos serveurs vers Microsoft Azure.</p></div>
    <div><h3>Cybersécurité</h3><p>Segmentation réseau, moindre privilège et audits.</p></div>
  </section>

  <h2>Données clients (Azure SQL Database)</h2>
  <p>Statut : ${statut}</p>
  ${contenu}
</main>
<footer>Tech IT - Azure App Service (F1) + Azure SQL Database - TP final</footer>
</body>
</html>`;
}

app.get('/', async (req, res) => {
  const start = Date.now();
  try {
    const data = await loadData();
    res.send(page({ ...data, ms: Date.now() - start }));
  } catch (err) {
    console.error('Erreur SQL :', err.message);
    res.status(503).send(page({ error: err.message }));
  }
});

// Point de contrôle utilisé pour la démo et la supervision
app.get('/health', async (req, res) => {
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
  res.status(500).send('Erreur 500 volontaire (test de l\'alerte Azure Monitor).');
});

app.listen(port, () => console.log(`Tech IT web en écoute sur le port ${port}`));
