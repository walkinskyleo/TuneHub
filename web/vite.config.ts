import vue from '@vitejs/plugin-vue';
import Icons from 'unplugin-icons/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    vue(),
    // v24 起图标集合按包名（@iconify-json/<prefix>）自动解析，无需再传 collections
    Icons({ compiler: 'vue3' }),
  ],
  server: {
    port: 5173,
    // 桌面外壳写死连 5173：被占用时直接报错，别再顺延到 5174 导致窗口白屏
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:8787',
      '/media': 'http://127.0.0.1:8787',
      '/thumb': 'http://127.0.0.1:8787',
      '/plugin-ui': 'http://127.0.0.1:8787',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
