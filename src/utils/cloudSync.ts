import { mergeApiKeys } from './appsScript';
import { mergeHackStates, normalizeHackState } from './hackSync';
import { mergeXpsStates, normalizeXpsPersistentState } from './xpsCourses';
import { buildPdfSyncMetadata, mergePdfStates, normalizePdfPersistentState } from './pdfStorage';
import {
  mergeExamSchedules,
  mergePlannerProgress,
  normalizeExamSchedule,
  normalizePlannerProgress,
} from './studyPlanner';
import {
  buildAttemptSyncPayload,
  mergeAttemptStates,
  normalizeAttemptState,
  omitRemovedEntries,
} from './examAttempts';
import { mergeDraftStates, normalizeDraftState } from './examDrafts';
import { buildJournalSyncPayload, mergeExamJournals, normalizeExamJournal } from './examDebrief';

type SyncPayload = Record<string, unknown>;

/** Map có khóa ổn định: thêm phần máy này chưa có, giữ bản của máy này khi trùng khóa. */
const ADDITIVE_MAP_KEYS = ['microVideos', 'microNotes', 'xpsNotes'] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isBlank(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  return isPlainObject(value) && Object.keys(value).length === 0;
}

/**
 * Trộn payload trên cloud vào payload của máy này trước khi ghi lại, để một máy cũ
 * không đè mất tiến độ của máy kia.
 * - `payload`: bản đầy đủ để đẩy lên.
 * - `patch`: chỉ những phần đã trộn, để áp dụng vào state của máy này.
 *
 * Chỉ mục đề thi (`examSync`) luôn lấy bản trên cloud; useCloudSync trộn riêng từng đề.
 * Trường không có quy tắc trộn (Anki, Error Log...) giữ bản của máy này; nếu máy này
 * đang trống (thiết bị mới) thì nhận bản trên cloud.
 */
export function mergeCloudPayload(
  local: SyncPayload,
  remote: SyncPayload
): { payload: SyncPayload; patch: SyncPayload } {
  const patch: SyncPayload = { ...mergeApiKeys(local, remote) };

  if (isPlainObject(remote.pdfState)) {
    patch.pdfState = buildPdfSyncMetadata(
      mergePdfStates(
        normalizePdfPersistentState(local.pdfState),
        normalizePdfPersistentState(remote.pdfState)
      )
    );
  }

  if (isPlainObject(remote.xpsState)) {
    const xpsState = mergeXpsStates(normalizeXpsPersistentState(local.xpsState), remote.xpsState);
    patch.xpsState = xpsState;
    patch.xpsPinnedCourseIds = xpsState.pinnedCourses;
  }

  if (Array.isArray(remote.completedLessonIds)) {
    const localIds = Array.isArray(local.completedLessonIds) ? local.completedLessonIds : [];
    patch.completedLessonIds = Array.from(new Set([...localIds, ...remote.completedLessonIds]));
  }

  const localSchedule = normalizeExamSchedule(local.examSchedule);
  const remoteSchedule = normalizeExamSchedule(remote.examSchedule);
  if (remoteSchedule) {
    patch.examSchedule = localSchedule
      ? mergeExamSchedules(localSchedule, remoteSchedule)
      : remoteSchedule;
  }

  if (isPlainObject(remote.plannerProgress)) {
    patch.plannerProgress = mergePlannerProgress(
      normalizePlannerProgress(local.plannerProgress),
      normalizePlannerProgress(remote.plannerProgress)
    );
  }

  const attempts = mergeAttemptStates(
    normalizeAttemptState(local.examAttempts),
    normalizeAttemptState(remote.examAttempts)
  );
  if (isPlainObject(remote.examAttempts)) {
    patch.examAttempts = buildAttemptSyncPayload(attempts);
  }

  if (isPlainObject(remote.examDrafts)) {
    patch.examDrafts = mergeDraftStates(
      normalizeDraftState(local.examDrafts),
      normalizeDraftState(remote.examDrafts)
    );
  }

  if (isPlainObject(remote.examJournal)) {
    patch.examJournal = buildJournalSyncPayload(
      omitRemovedEntries(
        mergeExamJournals(
          normalizeExamJournal(local.examJournal),
          normalizeExamJournal(remote.examJournal)
        ),
        attempts.removed
      )
    );
  }

  if (Array.isArray(remote.customHacks) || isPlainObject(remote.customHacksRemoved)) {
    const hacks = mergeHackStates(
      normalizeHackState(local.customHacks, local.customHacksRemoved),
      normalizeHackState(remote.customHacks, remote.customHacksRemoved)
    );
    patch.customHacks = hacks.items;
    patch.customHacksRemoved = hacks.removed;
  }

  ADDITIVE_MAP_KEYS.forEach((key) => {
    const localMap = local[key];
    const remoteMap = remote[key];
    if (isPlainObject(remoteMap)) {
      patch[key] = { ...remoteMap, ...(isPlainObject(localMap) ? localMap : {}) };
    }
  });

  Object.entries(remote).forEach(([key, value]) => {
    if (!(key in patch) && isBlank(local[key]) && !isBlank(value)) patch[key] = value;
  });

  return { payload: { ...local, ...patch }, patch };
}
