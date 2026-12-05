import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api, type ArtistCount, type Stats, type TagsData } from '../api';

/**
 * 资料库元数据缓存：标签字典、艺人列表、统计。
 * 这些数据跨页面共享，只做内存缓存；作品/音频列表不在这里缓存。
 */
export const useLibraryMetaStore = defineStore('libraryMeta', () => {
  const tags = ref<TagsData | null>(null);
  const artists = ref<ArtistCount[] | null>(null);
  const stats = ref<Stats | null>(null);

  let tagsPending: Promise<TagsData> | null = null;
  let artistsPending: Promise<ArtistCount[]> | null = null;
  let statsPending: Promise<Stats> | null = null;

  function ensureTags(): Promise<TagsData> {
    return tags.value ? Promise.resolve(tags.value) : refreshTags();
  }

  function refreshTags(): Promise<TagsData> {
    if (tagsPending) return tagsPending;
    tagsPending = api
      .tags()
      .then((data) => {
        tags.value = data;
        return data;
      })
      .finally(() => {
        tagsPending = null;
      });
    return tagsPending;
  }

  function ensureArtists(): Promise<ArtistCount[]> {
    return artists.value ? Promise.resolve(artists.value) : refreshArtists();
  }

  function refreshArtists(): Promise<ArtistCount[]> {
    if (artistsPending) return artistsPending;
    artistsPending = api
      .artists()
      .then((data) => {
        artists.value = data;
        return data;
      })
      .finally(() => {
        artistsPending = null;
      });
    return artistsPending;
  }

  function ensureStats(): Promise<Stats> {
    return stats.value ? Promise.resolve(stats.value) : refreshStats();
  }

  function refreshStats(): Promise<Stats> {
    if (statsPending) return statsPending;
    statsPending = api
      .stats()
      .then((data) => {
        stats.value = data;
        return data;
      })
      .finally(() => {
        statsPending = null;
      });
    return statsPending;
  }

  /* 分类/标签在设置里增删后，立刻刷新缓存，所有已接入的页面一起更新 */
  if (typeof window !== 'undefined') {
    window.addEventListener('tunehub:tags-changed', () => {
      tags.value = null;
      void refreshTags().catch(() => {
        /* 下一次 ensure 会重试 */
      });
    });
  }

  return {
    tags,
    artists,
    stats,
    ensureTags,
    refreshTags,
    ensureArtists,
    refreshArtists,
    ensureStats,
    refreshStats,
  };
});
