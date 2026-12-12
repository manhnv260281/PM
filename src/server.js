import { createApp } from './app.js';
import { config } from './config.js';
import { migrate } from './migrate.js';

await migrate({ log: () => {} });
createApp().listen(config.port, () => {
  console.log(`PM Xây lắp đang chạy tại http://localhost:${config.port}`);
});
