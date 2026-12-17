import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";

const config = loadConfig();
createApp({ config }).listen(config.port, () => console.log(`PixelMart API running on port ${config.port}`));
