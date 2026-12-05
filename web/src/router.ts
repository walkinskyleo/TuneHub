import { createRouter, createWebHistory } from 'vue-router';
import FoldersView from './modules/folders/FoldersView.vue';
import AudioLibraryView from './modules/audio/AudioLibraryView.vue';
import AssetLibraryView from './modules/assets/AssetLibraryView.vue';
import CategoryView from './modules/categories/CategoryView.vue';
import LooseView from './modules/categories/LooseView.vue';
import LibraryView from './modules/library/LibraryView.vue';
import WorkDetailPage from './modules/library/WorkDetailPage.vue';
import SearchView from './modules/search/SearchView.vue';
import SettingsView from './modules/system/SettingsView.vue';
import GeneralPanel from './modules/system/GeneralPanel.vue';
import FileTypesPanel from './modules/system/FileTypesPanel.vue';
import ScanRulesPanel from './modules/system/ScanRulesPanel.vue';
import TagsPanel from './modules/system/TagsPanel.vue';
import ArtistsPanel from './modules/system/ArtistsPanel.vue';
import AppearancePanel from './modules/system/AppearancePanel.vue';
import AboutPanel from './modules/system/AboutPanel.vue';
import PluginsPanel from './modules/system/PluginsPanel.vue';
import TasksView from './modules/tasks/TasksView.vue';
import TextWorkspace from './modules/text/TextWorkspace.vue';
import PluginView from './views/PluginView.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    // 详情是「盖在列表上的内容层」：默认视图仍是 LibraryView（同一组件实例被复用，
    // 列表与滚动位置不重建），详情走 overlay 命名视图，由 App.vue 渲染在内容区之上。
    { path: '/', components: { default: LibraryView }, meta: { title: '作品' } },
    { path: '/audio', component: AudioLibraryView, meta: { title: '音频' } },
    { path: '/assets', component: AssetLibraryView, meta: { title: '全部资产' } },
    { path: '/category/:id', component: CategoryView, meta: { title: '分类' } },
    { path: '/loose', component: LooseView, meta: { title: '零散' } },
    { path: '/folders', component: FoldersView, meta: { title: '文件夹' } },
    { path: '/work/:id', components: { default: LibraryView, overlay: WorkDetailPage }, meta: { overlay: true, title: '作品详情' } },
    { path: '/search', component: SearchView, meta: { title: '搜索' } },
    { path: '/tasks', component: TasksView, meta: { title: '任务' } },
    { path: '/text', component: TextWorkspace, meta: { title: '文本' } },
    // 插件页面：iframe 里是插件自己的文档，不参与宿主 KeepAlive（切走即卸载，声音随之停止）。
    { path: '/plugin/:id', component: PluginView, meta: { title: '插件' } },
    {
      path: '/settings',
      component: SettingsView,
      meta: { title: '设置' },
      children: [
        { path: '', redirect: '/settings/general' },
        { path: 'general', component: GeneralPanel },
        { path: 'filetypes', component: FileTypesPanel },
        { path: 'scan', component: ScanRulesPanel },
        { path: 'tags', component: TagsPanel },
        { path: 'artists', component: ArtistsPanel },
        { path: 'appearance', component: AppearancePanel },
        { path: 'plugins', component: PluginsPanel },
        { path: 'about', component: AboutPanel },
        { path: ':pathMatch(.*)*', redirect: '/settings/general' },
      ],
    },
  ],
});
