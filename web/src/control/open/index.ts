import { defineAsyncComponent } from 'vue';
import { api, type FsEntry, type ResolvedAsset } from '../../api';
import { router } from '../../router';
import { pushToast } from '../../stores/toast';
import { openRegion } from '../../stores/regionViews';
import { textView } from '../../stores/mediaOverlay';
import { fileName, fmtSize, roleLabel } from '../../utils';
import { copyPath, errorText, parentDir } from '../files';
import { revealFolder } from '../folders';
import { openImages, openVideo, playAsset } from '../media';

/**
 * 「打开一个对象」的唯一入口：页面只说要打开什么，播放器 / 浮层 / 侧栏 / 路由
 * 都由这里决定，不再每个页面自己拼一套。
 *
 * - 媒体动作既收 asset id 也收磁盘路径：路径先经 `/api/assets/resolve` 换成当前资产，
 *   重扫后 id 变化、文件还没入库的情况都在这里处理。
 * - 组件用 `defineAsyncComponent` 延迟取，避免 control 与 components 互相静态引用。
 */
export interface OpenRef {
  id?: number | null;
  path?: string | null;
}

const WorkDetailView = defineAsyncComponent(() => import('../../components/work/WorkDetailView.vue'));
const FileDetailView = defineAsyncComponent(() => import('../../components/file/FileDetail.vue'));

function normPath(p: string): string {
  return p.replace(/\//g, '\\').toLowerCase();
}

/** id / path → 当前资产；解析不到时说明原因并返回 null */
async function need(ref: OpenRef): Promise<ResolvedAsset | null> {
  const id = ref.id ?? null;
  const path = ref.path ?? null;
  if (id == null && !path) return null;
  try {
    const { items } = await api.resolveAssets(id != null ? { ids: [id] } : { paths: [path as string] });
    const hit =
      id != null
        ? items.find((i) => i.id === id)
        : items.find((i) => normPath(i.path) === normPath(path as string));
    if (hit) return hit;
  } catch (e) {
    pushToast(errorText(e), 'error');
    return null;
  }
  pushToast(path ? '这个文件还没入库，先扫描一次' : '这条资产已不在库里，重新扫描一下', 'info');
  return null;
}

/** ① 文件详情：右侧辅助侧边栏 */
export function openFileDetail(file: FsEntry): void {
  const dir = parentDir(file.path);
  openRegion('inspector', {
    title: '文件信息',
    component: FileDetailView,
    props: {
      file,
      parentPath: dir,
      onReveal: () => revealFolder(dir),
      onCopy: () => copyPath(file.path),
    },
  });
}

/** ② 作品详情：默认盖在内容区上的整页层；文件夹页要留在列表旁，用 inspector */
export function openWork(id: number, opts: { where?: 'main' | 'inspector' } = {}): void {
  if (opts.where === 'inspector') {
    openRegion('inspector', {
      title: '作品详情',
      component: WorkDetailView,
      props: { workId: id, embedded: true },
    });
    return;
  }
  void router.push(`/work/${id}`);
}

/** ③ 文本查看器：应用级浮层，只读预览正文，不离开当前页面 */
export async function previewText(ref: OpenRef): Promise<void> {
  const a = await need(ref);
  if (!a) return;
  try {
    const t = await api.text(a.id);
    textView.value = {
      id: t.id,
      title: fileName(t),
      subtitle: [t.work_title, roleLabel(t.role), fmtSize(t.size)].filter(Boolean).join(' · '),
      path: t.path,
      content: t.text_content,
    };
  } catch (e) {
    pushToast(errorText(e), 'error');
  }
}

/** ④ 在文本库打开：进入文本页并定位到这条（和上面的查看器是两个动作） */
export async function openTextLibrary(ref: OpenRef): Promise<void> {
  const a = await need(ref);
  if (a) await router.push(`/text?open=${a.id}`);
}

/** ⑤ 音频：交给底部播放条（不在队列里就自动补进去） */
export async function playAudio(ref: OpenRef): Promise<void> {
  const a = await need(ref);
  if (a) playAsset(a);
}

/** ⑥ 视频：交给 App 级视频浮层 */
export async function playVideo(ref: OpenRef): Promise<void> {
  const a = await need(ref);
  if (a) openVideo(a, [a.work_title, '视频'].filter(Boolean).join(' · '));
}

/** ⑦ 图片：交给 App 级图片预览 */
export async function previewImage(ref: OpenRef): Promise<void> {
  const a = await need(ref);
  if (!a) return;
  openImages([
    {
      src: api.thumbUrl(a.id, 1280),
      alt: fileName(a),
      caption: fileName(a),
      sub: [a.work_title, '图片'].filter(Boolean).join(' · '),
    },
  ]);
}
