import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { isDesktop } from './desktop';
import { router } from './router';
import './styles/theme.css';
import './styles/layout.css';
import './styles/pages.css';
import './styles/player.css';
import './styles/ui.css';

// 桌面外壳（Electron）里给 <html> 挂个标记：无边框窗口的拖拽区、窗口按钮都靠它生效
if (isDesktop) document.documentElement.classList.add('desktop');

createApp(App).use(createPinia()).use(router).mount('#app');
