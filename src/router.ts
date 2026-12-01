import { createRouter, createWebHistory } from 'vue-router';
import HomeView from '@/views/HomeView.vue';
import CatalogView from '@/views/CatalogView.vue';
import SettingsView from '@/views/SettingsView.vue';
import LogView from '@/views/LogView.vue';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/catalog', name: 'catalog', component: CatalogView },
    { path: '/settings', name: 'settings', component: SettingsView },
    { path: '/log', name: 'log', component: LogView },
  ],
});

export default router;
