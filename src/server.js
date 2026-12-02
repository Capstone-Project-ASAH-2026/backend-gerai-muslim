import app from './app.js';
import { env } from './config/env.js';

app.listen(env.port, () => {
  console.log(`Server backend berjalan di http://localhost:${env.port} (${env.nodeEnv})`);
});
