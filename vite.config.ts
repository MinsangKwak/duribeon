import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: '두리번',
        short_name: '두리번',
        description: '세상을 찍고, 알아 가고, 파트너와 함께 자라는 발견 게임',
        lang: 'ko',
        theme_color: '#1d2b24',
        background_color: '#1d2b24',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 판별 모델은 수십 MB라 앱 셸 사전 캐시에 넣지 않는다
        // 모델 파일은 transformers.js가 브라우저 Cache API에 따로 보관한다
        globPatterns: ['**/*.{js,css,html,svg,png,json}'],
        globIgnores: ['**/models/**'],
      },
    }),
  ],
});
