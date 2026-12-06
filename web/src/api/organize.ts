import { fetch, j } from './client';
import type {
  OrganizeApplyResult,
  OrganizeBatch,
  OrganizeEmptyResult,
  OrganizePlanResult,
  OrganizeProfile,
  OrganizeProfileData,
  OrganizeScanResult,
  OrganizeTrashList,
  OrganizeTrashResult,
  OrganizeUndoResult,
} from './types';

/** 整理：规范、体检、计划、执行、撤销。 */
export const organizeApi = {
  /** 规范 + 可用检测器清单 */
  organizeProfile() {
    return fetch('/api/organize/profile').then((r) => j<OrganizeProfileData>(r));
  },
  organizeSaveProfile(profile: OrganizeProfile) {
    return fetch('/api/organize/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    }).then((r) => j<{ profile: OrganizeProfile }>(r));
  },
  /** 体检：只读，不动任何文件 */
  organizeScan(opts: { roots?: string[]; detectors?: string[] } = {}) {
    return fetch('/api/organize/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
    }).then((r) => j<OrganizeScanResult>(r));
  },
  /** 把勾选的问题换成可执行步骤；服务端会再复核一遍磁盘。keep 指定重复文件留哪份 */
  organizePlan(scanId: string, keys: string[], keep: Record<string, string> = {}) {
    return fetch('/api/organize/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scanId, keys, keep }),
    }).then((r) => j<OrganizePlanResult>(r));
  },
  organizeApply(planId: string) {
    return fetch('/api/organize/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planId }),
    }).then((r) => j<OrganizeApplyResult>(r));
  },
  organizeBatches() {
    return fetch('/api/organize/batches').then((r) => j<{ items: OrganizeBatch[] }>(r));
  },
  organizeUndo(batchId: string) {
    return fetch('/api/organize/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batchId }),
    }).then((r) => j<OrganizeUndoResult>(r));
  },

  /* ---- 回收站 ---- */

  organizeTrash() {
    return fetch('/api/organize/trash').then((r) => j<OrganizeTrashList>(r));
  },
  organizeTrashRestore(ids: number[]) {
    return fetch('/api/organize/trash/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    }).then((r) => j<OrganizeTrashResult>(r));
  },
  /** 清空：文件交给系统回收站；不传 batchId 就是全部 */
  organizeTrashEmpty(batchId?: string) {
    return fetch('/api/organize/trash/empty', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(batchId ? { batchId } : {}),
    }).then((r) => j<OrganizeEmptyResult>(r));
  },
};
