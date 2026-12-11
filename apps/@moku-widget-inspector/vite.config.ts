import { marimo } from "@moku/proxy/vite";
import * as Vite from "vite-plus";

export default Vite.defineConfig({
  plugins: [marimo({ clientName: "Host Stream Explorer" })],
  server: { host: "127.0.0.1" },
});
