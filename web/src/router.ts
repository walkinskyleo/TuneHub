import { createRouter, createWebHistory } from 'vue-router';
import FoldersView from './modules/folders/FoldersView.vue';
import LibraryView from './modules/library/LibraryView.vue';
import WorkDetailView from './modules/library/WorkDetailView.vue';
import SearchView from './modules/search/SearchView.vue';
import SettingsView from './modules/system/SettingsView.vue';
import TasksView from './modules/tasks/TasksView.vue';
import TextWorkspace from './modules/text/TextWorkspace.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: LibraryView },
    { path: '/folders', component: FoldersView },
    { path: '/work/:id', component: WorkDetailView },
    { path: '/search', component: SearchView },
    { path: '/tasks', component: TasksView },
    { path: '/text', component: TextWorkspace },
    { path: '/settings', component: SettingsView },
  ],
});
