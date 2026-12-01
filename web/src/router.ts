import { createRouter, createWebHistory } from 'vue-router';
import FoldersView from './modules/folders/FoldersView.vue';
import LibraryView from './modules/library/LibraryView.vue';
import WorkDetailPage from './modules/library/WorkDetailPage.vue';
import SearchView from './modules/search/SearchView.vue';
import SettingsView from './modules/system/SettingsView.vue';
import TasksView from './modules/tasks/TasksView.vue';
import TextWorkspace from './modules/text/TextWorkspace.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    // 详情是「盖在列表上的内容层」：默认视图仍是 LibraryView（同一组件实例被复用，
    // 列表与滚动位置不重建），详情走 overlay 命名视图，由 App.vue 渲染在内容区之上。
    { path: '/', components: { default: LibraryView } },
    { path: '/folders', component: FoldersView },
    { path: '/work/:id', components: { default: LibraryView, overlay: WorkDetailPage }, meta: { overlay: true } },
    { path: '/search', component: SearchView },
    { path: '/tasks', component: TasksView },
    { path: '/text', component: TextWorkspace },
    { path: '/settings', component: SettingsView },
  ],
});
