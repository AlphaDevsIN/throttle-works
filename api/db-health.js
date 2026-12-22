const { MongoClient, ServerApiVersion } = require('mongodb');
const DATABASE = 'throttleworks_staging';
let connection;
function getClient() {
  if (!connection) {
    const client = new MongoClient(process.env.MONGODB_URI, {
      // Small staging Free cluster: reuse a limited pool per warm function.
      maxPoolSize: 3, minPoolSize: 0, maxIdleTimeMS: 20000,
      // Fail promptly when network access is missing rather than hanging requests.
      serverSelectionTimeoutMS: 7000, connectTimeoutMS: 5000,
      serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true }
    });
    connection = client.connect().catch(async err => {
      connection = undefined;
      await client.close().catch(() => {});
      throw err;
    });
  }
  return connection;
}
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  // Never connect production or any other branch to the staging database.
  if (process.env.VERCEL_ENV !== 'preview' ||
      process.env.VERCEL_GIT_COMMIT_REF !== 'feature/storefront-pages') {
    return res.status(404).json({ok:false});
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ok:false});
  }
  if (!process.env.MONGODB_URI) {
    return res.status(503).json({ok:false, status:'not_configured'});
  }
  try {
    const db = (await getClient()).db(DATABASE);
    await db.command({ ping: 1 });
    // Read only a reserved synthetic-check identifier. Never return documents.
    await db.collection('_staging_checks').findOne({_id:'connectivity-probe'}, {projection:{_id:1}});
    return res.status(200).json({ok:true, status:'connected', read:true});
  } catch (err) {
    const category = [13, 18, 8000].includes(err?.code) ? 'access_denied' :
      err?.name === 'MongoServerSelectionError' ? 'connection_unavailable' :
      err?.name === 'MongoParseError' || err?.name === 'MongoInvalidArgumentError' ? 'invalid_configuration' : 'connection_failed';
    console.error('Staging DB health:', category);
    return res.status(503).json({ok:false, status:category});
  }
};
