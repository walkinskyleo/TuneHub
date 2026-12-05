import { createRouter, createWebHistory } from 'vue-router';
// 首页保持同步：它是首屏页面，拆出去只会多一次请求
import LibraryView from './modules/library/LibraryView.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    // 详情是「盖在列表上的内容层」：默认视图仍是 LibraryView（同一组件实例被复用，
    // 列表与滚动位置不重建），详情走 overlay 命名视图，由 App.vue 渲染在内容区之上。
    { path: '/', components: { default: LibraryView }, meta: { title: '作品' } },
    {
      path: '/audio',
      component: () => import('./modules/audio/AudioLibraryView.vue'),
      meta: { title: '音频' },
    },
    {
      path: '/assets',
      component: () => import('./modules/assets/AssetLibraryView.vue'),
      meta: { title: '全部资产' },
    },
    {
      path: '/category/:id',
      component: () => import('./modules/categories/CategoryView.vue'),
      meta: { title: '分类' },
    },
    {
      path: '/loose',
      component: () => import('./modules/categories/LooseView.vue'),
      meta: { title: '零散' },
    },
    {
      path: '/folders',
      component: () => import('./modules/folders/FoldersView.vue'),
      meta: { title: '文件夹' },
    },
    {
      path: '/work/:id',
      components: {
        default: LibraryView,
        overlay: () => import('./modules/library/WorkDetailPage.vue'),
      },
      meta: { overlay: true, title: '作品详情' },
    },
    {
      path: '/search',
      component: () => import('./modules/search/SearchView.vue'),
      meta: { title: '搜索' },
    },
    {
      path: '/tasks',
      component: () => import('./modules/tasks/TasksView.vue'),
      meta: { title: '任务' },
    },
    {
      path: '/text',
      component: () => import('./modules/text/TextWorkspace.vue'),
      meta: { title: '文本' },
    },
    // 插件页面：iframe 里是插件自己的文档，不参与宿主 KeepAlive（切走即卸载，声音随之停止）。
    {
      path: '/plugin/:id',
      component: () => import('./views/PluginView.vue'),
      meta: { title: '插件' },
    },
    {
      path: '/settings',
      component: () => import('./modules/system/SettingsView.vue'),
      meta: { title: '设置' },
      children: [
        { path: '', redirect: '/settings/general' },
        {
          path: 'general',
          component: () => import('./modules/system/GeneralPanel.vue'),
        },
        {
          path: 'filetypes',
          component: () => import('./modules/system/FileTypesPanel.vue'),
        },
        {
          path: 'scan',
          component: () => import('./modules/system/ScanRulesPanel.vue'),
        },
        {
          path: 'tags',
          component: () => import('./modules/system/TagsPanel.vue'),
        },
        {
          path: 'artists',
          component: () => import('./modules/system/ArtistsPanel.vue'),
        },
        {
          path: 'appearance',
          component: () => import('./modules/system/AppearancePanel.vue'),
        },
        {
          path: 'plugins',
          component: () => import('./modules/system/PluginsPanel.vue'),
        },
        {
          path: 'about',
          component: () => import('./modules/system/AboutPanel.vue'),
        },
        { path: ':pathMatch(.*)*', redirect: '/settings/general' },
      ],
    },
  ],
});
